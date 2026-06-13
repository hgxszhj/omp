/**
 * Model facade exposed to extensions as `ctx.models`.
 *
 * Read-only model selection (list / current / resolve / family) plus an
 * out-of-band one-shot completion (`complete`). The completion builds its own
 * context and never touches session history — distinct from `pi.sendMessage`,
 * which injects into the live conversation. Credentials and telemetry are
 * resolved through core the same way the agent's own one-shot calls
 * (`inspect_image`, the eval completion bridge) are.
 */
import { type AgentTelemetryConfig, instrumentedCompleteSimple, resolveTelemetry } from "@oh-my-pi/pi-agent-core";
import type { Api, AssistantMessage, Context, Model, SimpleStreamOptions } from "@oh-my-pi/pi-ai";
import { modelFamilyToken } from "@oh-my-pi/pi-catalog/identity";
import type { ModelRegistry } from "../../config/model-registry";
import { formatModelString, getModelMatchPreferences, resolveModelRoleValue } from "../../config/model-resolver";
import type { Settings } from "../../config/settings";
import type { ExtensionCompleteOptions, ExtensionModelQuery } from "./types";

/**
 * Host-supplied runtime plumbing for `ctx.models.complete()`. Provided by the
 * extension runner, never by extension authors. All fields optional: without a
 * telemetry source the completion still runs, just without an OTEL span.
 */
export interface ExtensionModelCompleteDeps {
	/** Telemetry source; read per call so spans attach to the live session. */
	getTelemetry?: () => AgentTelemetryConfig | undefined;
	/** Session id for telemetry correlation. */
	getSessionId?: () => string | null | undefined;
	/** Oneshot telemetry scope, e.g. the calling tool name → `extension:<scope>`. */
	scope?: string;
	/** Test seam: overrides the underlying `completeSimple` round-trip. */
	completeImpl?: <TApi extends Api>(
		model: Model<TApi>,
		ctx: Context,
		options: SimpleStreamOptions,
	) => Promise<AssistantMessage>;
}

/**
 * Build the `ctx.models` facade. `getModel` is read lazily so `current()` always
 * reflects the live session model (it can change mid-session via `/model`).
 */
export function createExtensionModelQuery(
	modelRegistry: ModelRegistry,
	settings: Settings | undefined,
	getModel: () => Model | undefined,
	completeDeps?: ExtensionModelCompleteDeps,
): ExtensionModelQuery {
	// resolveModelRoleValue expands a role alias (`pi/slow`) to its full configured
	// priority list and tries each pattern — the same path core selection uses — so a
	// fallback model lower in the list still resolves. Plain model strings pass through
	// as a single pattern.
	const resolve = (spec: string): Model<Api> | undefined =>
		resolveModelRoleValue(spec, modelRegistry.getAvailable(), {
			settings,
			matchPreferences: getModelMatchPreferences(settings),
			modelRegistry,
		}).model;

	return {
		list: () => modelRegistry.getAvailable(),
		current: () => getModel(),
		resolve,
		family: (model: Model<Api>): string =>
			modelFamilyToken(modelRegistry.getCanonicalId(model) ?? model.id) || model.provider.toLowerCase(),
		complete: async (
			model: Model<Api> | string,
			request: Context,
			options?: ExtensionCompleteOptions,
		): Promise<AssistantMessage> => {
			const target = typeof model === "string" ? resolve(model) : model;
			if (!target) {
				throw new Error(`ctx.models.complete: no model matches "${String(model)}"`);
			}
			const apiKey = await modelRegistry.getApiKey(target);
			if (!apiKey) {
				throw new Error(`ctx.models.complete: no API key available for ${formatModelString(target)}`);
			}
			const streamOptions: SimpleStreamOptions = {
				// Pass the registry resolver (not a static key) so streamSimple can run the
				// central auth retry/rotation path on 401/usage-limit for OAuth credentials.
				apiKey: modelRegistry.resolver(target, completeDeps?.getSessionId?.() ?? undefined),
				signal: options?.signal,
				reasoning: options?.effort,
				toolChoice: options?.toolChoice,
			};
			return instrumentedCompleteSimple(target, request, streamOptions, {
				telemetry: resolveTelemetry(completeDeps?.getTelemetry?.(), completeDeps?.getSessionId?.() ?? undefined),
				oneshotKind: completeDeps?.scope ? `extension:${completeDeps.scope}` : "extension",
				completeImpl: completeDeps?.completeImpl,
			});
		},
	};
}

import { describe, expect, it } from "bun:test";
import { getBundledModel } from "@oh-my-pi/pi-ai/models";
import { PROVIDER_DESCRIPTORS } from "@oh-my-pi/pi-ai/provider-models/descriptors";
import { getProviderDefinition } from "@oh-my-pi/pi-ai/registry";
import { getOAuthProviders } from "@oh-my-pi/pi-ai/registry/oauth";
import type { Model } from "@oh-my-pi/pi-ai/types";
import { hookFetch } from "@oh-my-pi/pi-utils";

describe("BytePlus Coding Plan provider", () => {
	it("opens the Coding Plan page and validates against the Coding Plan API", async () => {
		const authUrls: string[] = [];
		const validationUrls: string[] = [];
		const provider = getProviderDefinition("byteplus-coding-plan");

		using _hook = hookFetch(input => {
			validationUrls.push(String(input));
			return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
		});

		const apiKey = await provider?.login?.({
			onAuth: info => authUrls.push(info.url),
			onPrompt: async () => "  byteplus-key  ",
		});

		expect(apiKey).toBe("byteplus-key");
		expect(getOAuthProviders().map(info => info.id)).toContain("byteplus-coding-plan");
		expect(authUrls).toEqual(["https://www.byteplus.com/en/activity/codingplan"]);
		expect(validationUrls).toEqual(["https://ark.ap-southeast.bytepluses.com/api/coding/v3/chat/completions"]);
	});

	it("discovers models from the dedicated Coding Plan endpoint", async () => {
		let requestedUrl = "";
		using _hook = hookFetch(input => {
			requestedUrl = input instanceof Request ? input.url : String(input);
			return new Response(
				JSON.stringify({
					data: [
						{
							id: "dola-seed-2.0-pro",
							name: "Dola Seed API Alias",
							context_length: "200000",
							max_completion_tokens: 64000,
						},
						{
							id: "skylark-embedding-vision-251215",
							name: "Skylark Embedding Vision",
							context_length: "4096",
							max_completion_tokens: 4096,
						},
						{
							id: "seedance-1-0-pro-250528",
							name: "Seedance 1.0 Pro",
							context_length: "8192",
							max_completion_tokens: 8192,
						},
					],
				}),
				{ headers: { "content-type": "application/json" } },
			);
		});

		const descriptor = PROVIDER_DESCRIPTORS.find(item => item.providerId === "byteplus-coding-plan");
		const models = await descriptor?.createModelManagerOptions({ apiKey: "test-key" }).fetchDynamicModels?.();
		expect(models?.map(item => item.id)).toEqual(["dola-seed-2.0-pro"]);
		const model = models?.[0] as Model<"openai-completions"> | undefined;

		expect(descriptor?.defaultModel).toBe("dola-seed-2.0-pro");
		expect(requestedUrl).toBe("https://ark.ap-southeast.bytepluses.com/api/coding/v3/models");
		expect(model?.provider).toBe("byteplus-coding-plan");
		expect(model?.id).toBe("dola-seed-2.0-pro");
		expect(model?.name).toBe("Dola Seed API Alias");
		expect(model?.baseUrl).toBe("https://ark.ap-southeast.bytepluses.com/api/coding/v3");
		expect(model?.api).toBe("openai-completions");
		expect(model?.reasoning).toBe(true);
		expect(model?.contextWindow).toBe(200000);
		expect(model?.maxTokens).toBe(64000);
		if (model?.api !== "openai-completions") {
			throw new Error("Expected BytePlus Coding Plan discovery to return OpenAI completions models");
		}
		expect(model.compat?.supportsStore).toBe(false);
		expect(model.compat?.supportsDeveloperRole).toBe(false);
	});

	it("does not probe the Coding Plan catalog without an API key", () => {
		const descriptor = PROVIDER_DESCRIPTORS.find(item => item.providerId === "byteplus-coding-plan");
		const options = descriptor?.createModelManagerOptions({});

		expect(options?.fetchDynamicModels).toBeUndefined();
	});

	it("bundles the default Coding Plan model for startup selection before discovery", () => {
		const model = getBundledModel("byteplus-coding-plan", "dola-seed-2.0-pro");

		expect(model.provider).toBe("byteplus-coding-plan");
		expect(model.api).toBe("openai-completions");
		expect(model.baseUrl).toBe("https://ark.ap-southeast.bytepluses.com/api/coding/v3");
		expect(model.contextWindow).toBe(262144);
		expect(model.maxTokens).toBe(131072);
	});

	it("bundles the console-selected ark-code-latest alias", () => {
		const model = getBundledModel("byteplus-coding-plan", "ark-code-latest");

		expect(model.provider).toBe("byteplus-coding-plan");
		expect(model.api).toBe("openai-completions");
		expect(model.baseUrl).toBe("https://ark.ap-southeast.bytepluses.com/api/coding/v3");
		expect(model.contextWindow).toBe(262144);
		expect(model.maxTokens).toBe(131072);
	});
});

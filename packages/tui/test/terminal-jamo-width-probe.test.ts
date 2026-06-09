import { describe, expect, it } from "bun:test";
import {
	parseTerminalCursorPositionResponse,
	resolveHangulCompatibilityJamoWidthFromProbe,
	shouldProbeHangulCompatibilityJamoWidth,
} from "@oh-my-pi/pi-tui/terminal";

describe("Hangul Compatibility Jamo width terminal probe", () => {
	it("parses terminal cursor-position reports", () => {
		expect(parseTerminalCursorPositionResponse("\x1b[12;34R")).toEqual({ row: 12, col: 34 });
		expect(parseTerminalCursorPositionResponse("\x1b[0;34R")).toBeNull();
		expect(parseTerminalCursorPositionResponse("\x1b[12;0R")).toBeNull();
		expect(parseTerminalCursorPositionResponse("\x1b[?997;1n")).toBeNull();
	});

	it("resolves a narrow or wide jamo delta", () => {
		expect(resolveHangulCompatibilityJamoWidthFromProbe({ row: 24, col: 1 }, { row: 24, col: 2 })).toBe(1);
		expect(resolveHangulCompatibilityJamoWidthFromProbe({ row: 24, col: 1 }, { row: 24, col: 3 })).toBe(2);
	});

	it("rejects ambiguous cursor-position deltas", () => {
		expect(resolveHangulCompatibilityJamoWidthFromProbe({ row: 24, col: 1 }, { row: 23, col: 2 })).toBeNull();
		expect(resolveHangulCompatibilityJamoWidthFromProbe({ row: 24, col: 1 }, { row: 24, col: 1 })).toBeNull();
		expect(resolveHangulCompatibilityJamoWidthFromProbe({ row: 24, col: 1 }, { row: 24, col: 4 })).toBeNull();
	});

	it("probes on macOS, remote sessions, or known macOS terminal identities", () => {
		expect(shouldProbeHangulCompatibilityJamoWidth({}, "darwin")).toBe(true);
		expect(shouldProbeHangulCompatibilityJamoWidth({}, "linux")).toBe(false);
		expect(shouldProbeHangulCompatibilityJamoWidth({ SSH_TTY: "/dev/pts/1" }, "linux")).toBe(true);
		expect(shouldProbeHangulCompatibilityJamoWidth({ TERM_PROGRAM: "Apple_Terminal" }, "linux")).toBe(true);
		expect(shouldProbeHangulCompatibilityJamoWidth({ TERM_PROGRAM: "iTerm.app" }, "linux")).toBe(true);
		expect(
			shouldProbeHangulCompatibilityJamoWidth({ GHOSTTY_RESOURCES_DIR: "/Applications/Ghostty.app" }, "linux"),
		).toBe(true);
	});
});

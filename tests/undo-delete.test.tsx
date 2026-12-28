// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useUndoDelete } from "@/lib/use-undo-delete";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useUndoDelete", () => {
  it("itinatago agad ang row pero hindi pa binubura", () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useUndoDelete(commit, 5000));

    act(() => result.current.requestDelete("a", "Gi"));

    expect(result.current.hiddenIds).toEqual(["a"]);
    expect(result.current.pending?.id).toBe("a");
    expect(commit).not.toHaveBeenCalled();
  });

  it("itinutuloy ang pagbura pagkalipas ng limang segundo", () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useUndoDelete(commit, 5000));

    act(() => result.current.requestDelete("a", "Gi"));
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(commit).toHaveBeenCalledWith("a");
    expect(result.current.pending).toBeNull();
    expect(result.current.hiddenIds).toEqual(["a"]);
  });

  it("ibinabalik ang row kapag inundo, at hindi na binubura", () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useUndoDelete(commit, 5000));

    act(() => result.current.requestDelete("a", "Gi"));
    act(() => result.current.undo());
    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(result.current.hiddenIds).toEqual([]);
    expect(commit).not.toHaveBeenCalled();
  });

  it("isinasagawa agad ang una kapag may bagong binura", () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useUndoDelete(commit, 5000));

    act(() => result.current.requestDelete("a", "Gi"));
    act(() => result.current.requestDelete("b", "El Fili"));

    expect(commit).toHaveBeenCalledWith("a");
    expect(result.current.hiddenIds).toEqual(["a", "b"]);
  });

  it("natutuloy ang pagbura kahit umalis ang user sa pahina", () => {
    const commit = vi.fn();
    const { result, unmount } = renderHook(() => useUndoDelete(commit, 5000));

    act(() => result.current.requestDelete("a", "Gi"));
    unmount();

    expect(commit).toHaveBeenCalledWith("a");
  });
});

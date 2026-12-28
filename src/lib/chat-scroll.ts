/** Gaano kalapit sa ilalim ang itinuturing pa ring "nasa ilalim". */
export const FOLLOW_THRESHOLD_PX = 80;

type ScrollMetrics = {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  threshold?: number;
};

/**
 * Kung ang estudyante ay nag-scroll pataas para magbasa, hindi natin
 * hinahatak pabalik sa ilalim sa bawat token — doon lang tayo sumusunod
 * kapag siya mismo ang nasa ilalim.
 */
export function isNearBottom({
  scrollTop,
  scrollHeight,
  clientHeight,
  threshold = FOLLOW_THRESHOLD_PX,
}: ScrollMetrics): boolean {
  return scrollHeight - scrollTop - clientHeight <= threshold;
}

function fieldPointFromClient(clientX, clientY, rect) {
  if (!rect || !Number.isFinite(rect.width) || !Number.isFinite(rect.height) || rect.width <= 0 || rect.height <= 0) {
    throw new TypeError('A visible field rectangle is required to aim a pass.');
  }
  return {
    x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
    y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100))
  };
}

function nearestReceiverToPoint(receivers, routeDestination, point) {
  if (!Array.isArray(receivers) || receivers.length === 0 || typeof routeDestination !== 'function' || !point) return null;
  return receivers
    .map(receiver => ({ receiver, end: routeDestination(receiver) }))
    .filter(item => item.end && Number.isFinite(item.end.x) && Number.isFinite(item.end.y))
    .sort((a, b) => Math.hypot(a.end.x - point.x, a.end.y - point.y) - Math.hypot(b.end.x - point.x, b.end.y - point.y))[0] || null;
}

function isPointerDrag(startX, startY, endX, endY, threshold = 12) {
  return [startX, startY, endX, endY, threshold].every(Number.isFinite)
    && Math.hypot(endX - startX, endY - startY) >= Math.max(1, threshold);
}

module.exports = { fieldPointFromClient, isPointerDrag, nearestReceiverToPoint };

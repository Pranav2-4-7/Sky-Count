export function applyEdits(detections, actions) {
  const added = new Map();
  const active = new Map(detections.map(detection => [detection.id, detection]));
  const removed = [];
  for (const action of actions) {
    if (action.type === 'add') {
      added.set(action.detection.id, action.detection);
      active.set(action.detection.id, action.detection);
    } else {
      const detection = active.get(action.id);
      if (!detection) continue;
      active.delete(action.id);
      if (added.has(action.id)) added.delete(action.id);
      else removed.push({ ...detection, status: 'manual-removed' });
    }
  }
  return { active: [...active.values()], added: added.size, removed };
}

export function manualDetection(id, x, y, width, height) {
  const clamp = value => Math.max(0, Math.min(1, value));
  return {
    id, label: 'car', confidence: null, status: 'manual-add',
    center: [x, y],
    box: [clamp(x - 11 / width), clamp(y - 8 / height),
          clamp(x + 11 / width), clamp(y + 8 / height)]
  };
}

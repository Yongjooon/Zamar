export const isCongregation = (role) => /회중|성도|congregation/i.test(role);
export const isSinger = (role) => /싱어|보컬|찬양대|singer|vocal/i.test(role);

// Older assignments contain names only. Match a name only when it identifies one member.
export function resolveAssignees(position, members) {
  const ids = [];
  const unresolved = [];
  if (Array.isArray(position.assigneeIds)) {
    position.assigneeIds.forEach((uid, index) => {
      if (members.some((member) => member.uid === uid)) ids.push(uid);
      else unresolved.push(position.assignees?.[index] || '탈퇴한 회원');
    });
  } else {
    for (const name of position.assignees ?? []) {
      const matches = members.filter((member) => member.name.trim() === name.trim());
      if (matches.length === 1) ids.push(matches[0].uid);
      else unresolved.push(name);
    }
  }
  return { ids: [...new Set(ids)], unresolved };
}

export function toggleAssignee(ids, uid, role) {
  if (ids.includes(uid)) return ids.filter((id) => id !== uid);
  return isSinger(role) ? [...ids, uid] : [uid];
}

export function positionRoster(entries, members) {
  const assigned = new Set();
  const positions = entries.filter((entry) => !isCongregation(entry.role)).map((entry) => {
    if (!members) return { ...entry, memberIds: [] };
    const { ids, unresolved } = resolveAssignees(entry, members);
    ids.forEach((uid) => assigned.add(uid));
    return { ...entry, memberIds: ids, assignees: [...ids.map((uid) => members.find((member) => member.uid === uid).name), ...unresolved] };
  });
  if (members) {
    const congregation = members.filter((member) => !assigned.has(member.uid));
    positions.push({ id: 'automatic-congregation', role: '회중', memberIds: congregation.map((member) => member.uid), assignees: congregation.map((member) => member.name) });
  } else {
    positions.push(...entries.filter((entry) => isCongregation(entry.role)).map((entry) => ({ ...entry, memberIds: [] })));
  }
  return positions;
}

import { useEffect, useId, useRef, useState } from 'react';
import { MAX_ASSIGNEES } from '../../shared/team.js';
import { isSinger, toggleAssignee } from '../../shared/positions.js';
import Icon from './Icon.jsx';

export default function AssigneePicker({ role, members, selected, unavailable, unresolved, disabled, onChange }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const container = useRef(null);
  const multiple = isSinger(role);
  useEffect(() => {
    if (!open) return;
    function outside(event) { if (!container.current?.contains(event.target)) setOpen(false); }
    function escape(event) { if (event.key === 'Escape') setOpen(false); }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const names = selected.map((uid) => members?.find((member) => member.uid === uid)?.name).filter(Boolean);
  return <div className="assigneePicker" ref={container}>
    <span className="assigneeLabel">담당자 <small>{multiple ? '여러 명 선택 가능' : '한 명 선택'}</small></span>
    <button className="input assigneeTrigger" type="button" disabled={disabled || !members}
      aria-label={(role || '포지션') + ' 담당자: ' + ([...names, ...unresolved].join(', ') || '선택 안 됨')}
      aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <span>{[...names, ...unresolved].join(', ') || (members ? '회원을 선택해 주세요' : '회원 목록을 불러오는 중…')}</span>
      <Icon name={open ? 'close' : 'chevDown'} />
    </button>
    {unresolved.length > 0 && <p className="formError">회원 확인 필요: {unresolved.join(', ')}. 선택을 초기화하거나 등록 회원을 다시 선택해 주세요.</p>}
    {open && <div className="assigneeDropdown" id={id} role="group" aria-label={role + ' 담당자 선택'}>
      <div className="assigneeOptions">
        {members.map((member) => {
          const checked = selected.includes(member.uid);
          const assignedRole = unavailable.get(member.uid);
          const full = multiple && selected.length >= MAX_ASSIGNEES;
          const duplicateName = members.some((other) => other.uid !== member.uid && other.name === member.name);
          return <button className={'assigneeOption' + (checked ? ' selected' : '')} key={member.uid} type="button"
            aria-pressed={checked} disabled={disabled || (!checked && (Boolean(assignedRole) || full))}
            onClick={() => onChange(toggleAssignee(selected, member.uid, role))}>
            <span className="assigneeCheck">{checked && <Icon name="check" />}</span>
            <span>{member.name}{duplicateName && <small> · {member.loginId || member.uid.slice(-6)}</small>}</span>
            {assignedRole && !checked && <small className="assigneeUnavailable">{assignedRole} 배정됨</small>}
          </button>;
        })}
        {members.length === 0 && <p className="weekHint">선택할 회원이 없습니다.</p>}
      </div>
      <div className="assigneeFooter">
        <span className="weekHint">같은 사람을 다시 누르면 선택이 취소돼요.</span>
        <button className="ghostBtn" type="button" disabled={disabled || (!selected.length && !unresolved.length)} onClick={() => onChange([])}>선택 초기화</button>
      </div>
    </div>}
  </div>;
}

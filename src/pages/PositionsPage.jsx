import Icon from '../components/Icon.jsx';

const patterns = [
  [/인도자|예배 인도|worship leader|conductor/i, 'conductor', 'lead'],
  [/싱어|보컬|찬양대|singer|vocal/i, 'mic', 'vocal'],
  [/신디|신시|synth/i, 'synth', 'band'],
  [/피아노|건반|키보드|piano|keyboard/i, 'piano', 'band'],
  [/드럼|drum|percussion/i, 'drum', 'band'],
  [/베이스|bass/i, 'bass', 'band'],
  [/어쿠스틱|통기타|acoustic/i, 'acousticGuitar', 'band'],
  [/일렉|기타|electric|guitar/i, 'electricGuitar', 'band'],
  [/엔지니어|음향|믹서|engineer|audio|sound/i, 'mixer', 'support'],
  [/ppt|미디어|자막|영상|media|slides/i, 'presentation', 'support'],
  [/회중|성도|congregation/i, 'people', 'congregation'],
];
const groups = [['lead', '인도자', 'conductor'], ['vocal', '싱어', 'mic'], ['band', '세션'], ['support', '엔지니어 · 미디어'], ['congregation', '회중', 'people']];

function EmptyRole() { return <span className="emptyRole"><Icon name="user" />미배정</span>; }

export default function PositionsPage({ week, result, profile }) {
  const positions = (result?.entries ?? []).map((position) => {
    const match = patterns.find(([pattern]) => pattern.test(position.role));
    return { ...position, icon: match?.[1] ?? 'music', group: match?.[2] ?? 'band' };
  });
  const myPositions = profile ? positions.filter((position) => position.assignees.some((name) => name.trim() === profile.name.trim())) : [];
  const people = new Set(positions.flatMap((position) => position.assignees));
  return <>
    {profile && <section className="myPositionCard" aria-label="나의 포지션">
      <div className="myPositionContent"><p>{profile.name} 님의 포지션</p>
        <div className="myPositionValue">{myPositions.length ? myPositions.map((position) => <span key={position.id}><Icon name={position.icon} />{position.role}</span>)
          : <span className="myPositionEmpty">{week && !result ? '배정을 확인하고 있어요' : '이번 주 배정이 없어요'}</span>}</div>
      </div><img className="churchImage" src="/church.png" alt="햇살이 들어오는 예배 공간" width="300" height="150" />
    </section>}
    <section aria-labelledby="assignments-heading">
      <div className="sectionHead"><h2 id="assignments-heading">함께 섬기는 사람들</h2>
        {positions.length > 0 && <span className="countLabel">{people.size}명 · {positions.length}개 포지션</span>}</div>
      {positions.length > 0 ? <div className="card rosterPanel">
        {groups.map(([id, label, icon]) => {
          const roles = positions.filter((position) => position.group === id);
          if (!roles.length) return null;
          return <section className="rosterGroup" key={id} aria-label={label}>
            <h3 className="groupTitle">{icon && <Icon name={icon} />}{label}</h3>
            {['lead', 'vocal', 'congregation'].includes(id) ? <div className="namesOnly">
              {roles.flatMap((role) => role.assignees).length ? roles.flatMap((role) => role.assignees).map((name, index) => <span key={name + index} className={name === profile?.name ? 'myName' : undefined}>
                {name}{name === profile?.name && <small className="myMark">나</small>}</span>) : <EmptyRole />}
            </div> : roles.map((position) => <div className="rosterRole" key={position.id}>
              <span className="roleLabel"><Icon name={position.icon} />{position.role}</span>
              <span className="rolePeople">{position.assignees.length ? position.assignees.map((name, index) => <span key={name + index}>
                {name}{name === profile?.name && <small className="myMark">나</small>}</span>) : <EmptyRole />}</span>
            </div>)}
          </section>;
        })}
      </div> : <div className={'card empty' + (result?.error ? ' formError' : '')} role={result?.error ? 'alert' : 'status'}>
        <Icon name="positions" />{result?.error ?? (week && !result ? '배정 정보를 불러오는 중…' : '등록된 배정이 없습니다.')}
      </div>}
    </section>
  </>;
}

import { type FormEvent, useState } from 'react';
import { FOLDER_MAX, GENERATED_LENGTH, GENERATOR_DEFAULTS, type GeneratorOptions } from '../../../core/settings.ts';
import type { ItemInput, ItemView } from '../../../shared/api.ts';
import { Button } from '../components/Button.tsx';
import { namedChoices, SelectField, TextField } from '../components/Field.tsx';
import { Alert } from '../components/Notice.tsx';
import { Plain } from '../components/Secret.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';
import { folderNames, sharedHolders } from './folders.ts';

const KINDS: { name: 'lower' | 'upper' | 'digits' | 'symbols'; label: string }[] = [
  { name: 'lower', label: '소문자' },
  { name: 'upper', label: '대문자' },
  { name: 'digits', label: '숫자' },
  { name: 'symbols', label: '특수문자' },
];

/** 길이와 글자 종류를 골라 비밀번호를 만든다. */
function Generator({ onUse }: { onUse: (password: string) => void }) {
  const { act } = useVault();
  const { busy, error, ask } = useAsk();
  const [options, setOptions] = useState<GeneratorOptions>(GENERATOR_DEFAULTS);
  const [length, setLength] = useState(String(GENERATOR_DEFAULTS.length));
  const [made, setMade] = useState('');
  return (
    <fieldset className="generator">
      <legend>비밀번호 만들기</legend>
      <TextField id="gen-length" type="number" min={GENERATED_LENGTH.min} max={GENERATED_LENGTH.max} label="길이" value={length} onText={setLength} />
      <div className="kinds">
        {KINDS.map(({ name, label }) => (
          <label key={name} className="tick">
            <input type="checkbox" id={`gen-${name}`} checked={options[name]} onChange={(event) => setOptions({ ...options, [name]: event.target.checked })} />
            {label}
          </label>
        ))}
      </div>
      <Alert text={error} />
      {made && <Plain text={made} />}
      <div className="buttons">
        <Button act="generate" variant="outline" icon="renew" busy={busy} onClick={() => void ask(async () => setMade(await act('generate', [{ ...options, length: Number(length) }])))}>
          {made ? '다시 만들기' : '만들기'}
        </Button>
        {made && (
          <Button act="use-generated" onClick={() => onUse(made)}>
            이 비밀번호 쓰기
          </Button>
        )}
      </div>
    </fieldset>
  );
}

interface Props {
  /** null 이면 새로 추가한다 */
  item: ItemView | null;
  onDone: (id: string) => void;
  onCancel: () => void;
}

export function ItemEditor({ item, onDone, onCancel }: Props) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [input, setInput] = useState<ItemInput>({ name: item?.name ?? '', url: item?.url ?? '', account: item?.account ?? '', password: '', memo: item?.memo ?? '', folder: item?.folder ?? '' });
  const [team, setTeam] = useState('');
  const [shown, setShown] = useState(false);
  const [making, setMaking] = useState(false);
  const [checked, setChecked] = useState(false);
  const [follow, setFollow] = useState(true);
  const teams = namedChoices(view.teams);
  /** 새로 넣는 폴더의 비밀번호가 모두 함께 가진 권한. 나는 추가하면 관리하게 되므로 뺀다. */
  const folder = input.folder.replace(/\s+/g, ' ').trim();
  const shared = item || !folder ? [] : sharedHolders(view.items.filter((other) => other.folder === folder)).filter(({ who, level }) => level !== '' && who !== `m:${view.me?.id}`);
  const set = (part: Partial<ItemInput>): void => setInput((old) => ({ ...old, ...part }));

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setChecked(true);
    if (!input.name.trim() || (!item && !input.password)) return;
    void ask(async () => {
      if (!item) {
        const id = await act('addItem', [{ ...input, team: teams.idOf(team) }], '저장했습니다.');
        if (follow && shared.length > 0) await act('setAccess', [id, shared.map(({ who, level }) => ({ who, level }))]);
        return onDone(id);
      }
      await act('editItem', [item.id, input], '저장했습니다.');
      onDone(item.id);
    });
  };

  return (
    <form className="editor" onSubmit={submit} noValidate>
      <header className="leaf-head">
        <div className="ttl">
          <h1>{item ? '비밀번호 고치기' : '비밀번호 추가'}</h1>
          <p className="muted">{item ? item.name : '추가한 사람이 관리합니다. 권한은 나중에도 바꿀 수 있습니다.'}</p>
        </div>
      </header>
      <div className="editor-body">
        <TextField id="item-name" label="이름" error={checked && !input.name.trim() ? '이름을 넣어 주세요.' : ''} value={input.name} onText={(name) => set({ name })} autoFocus />
        <TextField id="item-id" className="code" label="아이디" value={input.account} onText={(account) => set({ account })} />
        <TextField
          id="item-password"
          className="code"
          type={shown ? 'text' : 'password'}
          autoComplete="new-password"
          label="비밀번호"
          hint={item ? '비워 두면 지금 비밀번호를 그대로 씁니다. 새로 넣으면 전에 쓰던 것은 지난 비밀번호에 남습니다.' : undefined}
          error={checked && !item && !input.password ? '비밀번호를 넣어 주세요.' : ''}
          value={input.password}
          onText={(password) => set({ password })}
          side={
            <>
              <Button act="toggle-typed" variant="outline" aria-pressed={shown} onClick={() => setShown(!shown)}>
                {shown ? '가리기' : '보기'}
              </Button>
              <Button act="open-generator" variant="outline" aria-expanded={making} onClick={() => setMaking(!making)}>
                자동으로 만들기
              </Button>
            </>
          }
        />
        {making && (
          <Generator
            onUse={(password) => {
              set({ password });
              setMaking(false);
            }}
          />
        )}
        <TextField id="item-url" label="주소" value={input.url} onText={(url) => set({ url })} />
        <TextField id="item-folder" label="폴더" list="folder-names" maxLength={FOLDER_MAX} hint="같은 이름을 넣으면 한 폴더로 묶입니다. 비우면 폴더 없이 둡니다." value={input.folder} onText={(name) => set({ folder: name })} />
        <datalist id="folder-names">
          {folderNames(view.items).map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        {shared.length > 0 && (
          <div className="field">
            <label className="tick">
              <input type="checkbox" id="follow-folder" checked={follow} onChange={(event) => setFollow(event.target.checked)} />
              '{folder}' 폴더와 같은 권한 주기
            </label>
            <p className="hint">이 폴더의 비밀번호가 모두 함께 가진 권한입니다: {shared.map(({ name, level }) => `${name} ${level}`).join(', ')}</p>
          </div>
        )}
        <div className="field">
          <label htmlFor="item-memo">메모</label>
          <textarea id="item-memo" className="input" value={input.memo} onChange={(event) => set({ memo: event.target.value })} />
        </div>
        {!item && <SelectField id="item-team" label="같이 쓸 팀" hint="고른 팀은 보기 권한을 받습니다." choices={teams.choices} empty="나만 보기" value={team} onPick={setTeam} />}
        <Alert text={error} />
      </div>
      <footer className="editor-foot">
        <Button act="cancel-edit" variant="outline" onClick={onCancel}>
          취소
        </Button>
        <Button act="save-item" type="submit" busy={busy}>
          저장
        </Button>
      </footer>
    </form>
  );
}

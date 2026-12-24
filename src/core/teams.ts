/** 팀. 팀마다 열쇠 한 벌이 있고, 사람이 빠지면 그 열쇠와 팀이 보던 비밀번호의 열쇠를 바꾼다. */
import { ALL_TEAM, team as teamPrincipal } from './changes.ts';
import { newId } from './crypto.ts';
import { BeomkeyError, must } from './errors.ts';
import { freshItems, freshPair } from './access.ts';
import { hasMemberName } from './members.ts';
import { hasTeamName, type Item, liveItems, type Team } from './state.ts';
import type { Vault } from './vault.ts';

const heldBy = (vault: Vault, teamId: string): Item[] => liveItems(vault.state).filter((item) => item.holders[teamPrincipal(teamId)] !== undefined);

/** 사람이 만든 팀 ('전 직원'은 빼고) */
export const madeTeams = (vault: Vault): Team[] => [...vault.state.teams.values()].filter((group) => group.id !== ALL_TEAM);

function cleanName(vault: Vault, name: string, except?: string): string {
  const clean = name.trim();
  if (!clean) throw new BeomkeyError('needTeamName');
  if (hasTeamName(vault.state, clean, except)) throw new BeomkeyError('sameTeamName');
  if (hasMemberName(vault, clean)) throw new BeomkeyError('sameMemberName');
  return clean;
}

export function createTeam(vault: Vault, name: string): string {
  const id = newId();
  vault.change<'team.create'>({ do: 'team.create', team: id, name: cleanName(vault, name), key: freshPair(vault) });
  return id;
}

export function renameTeam(vault: Vault, id: string, name: string): void {
  const clean = cleanName(vault, name, id);
  if (must(vault.state.teams.get(id)).name !== clean) vault.change<'team.rename'>({ do: 'team.rename', team: id, name: clean });
}

export function deleteTeam(vault: Vault, id: string): void {
  vault.change<'team.delete'>({ do: 'team.delete', team: id, fresh: { items: freshItems(vault, heldBy(vault, id)) } });
}

export function setTeamMember(vault: Vault, id: string, member: string, inTeam: boolean): void {
  const group = must(vault.state.teams.get(id));
  if (group.members.has(member) === inTeam) return;
  if (inTeam) {
    vault.change<'team.join'>({ do: 'team.join', team: id, member });
    return;
  }
  vault.change<'team.leave'>({
    do: 'team.leave',
    team: id,
    member,
    fresh: { teams: { [id]: freshPair(vault) }, items: freshItems(vault, heldBy(vault, id)) },
  });
}

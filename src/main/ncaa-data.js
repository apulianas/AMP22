'use strict';

const P = require('../shared/plays');

const digits = value => /^\d+$/.test(value);
const num = value => value === '' || value == null ? null : Number.isFinite(Number(value)) ? Number(value) : null;
const yes = value => value === 'true';
const selectable = team => ['fbs', 'fcs'].includes(team?.division);
const NCAA_PBP_COLUMNS = [
  'game_id', 'id_play', 'season', 'orig_play_type', 'play_type', 'play_text', 'ot_synthesized', 'pos_team', 'def_pos_team',
  'penalty_no_play', 'sack', 'pass', 'rush', 'completion', 'int', 'penalty_flag', 'touchdown', 'pass_td', 'rush_td',
  'turnover_vec', 'fumble_vec', 'safety', 'firstD_by_yards', 'firstD_by_penalty', 'downs_turnover', 'score_pts', 'punt_blocked',
  'period', 'clock.minutes', 'clock.seconds', 'down', 'distance', 'yard_line', 'drive_number', 'yards_gained',
  'pos_team_score', 'def_pos_team_score', 'fg_made', 'passer_player_name', 'rusher_player_name', 'receiver_player_name',
  'interception_player_name', 'kickoff_player_name', 'fg_kicker_player_name', 'punter_player_name',
  'kickoff_returner_player_name', 'punt_returner_player_name', 'yds_kickoff', 'yds_punted', 'yds_fg',
  'yds_kickoff_return', 'yds_punt_return', 'yds_int_return', 'yds_penalty', 'drive_result', 'yards_to_goal', 'Goal_To_Go',
];
const abbreviations = {
  mich: 'michigan', fla: 'florida', tenn: 'tennessee', ark: 'arkansas', conn: 'connecticut',
  ill: 'illinois', ky: 'kentucky', wash: 'washington', ala: 'alabama', ariz: 'arizona',
  colo: 'colorado', mo: 'missouri', la: 'louisiana', caro: 'carolina', val: 'valley', ga: 'georgia',
};

function teamKey(name) {
  const key = (name || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/\b([a-z]+)\./g, (match, word) => abbreviations[word] || match)
    .replace(/\bst\b\.?/g, 'state').replace(/\b(?:university|u\.)$/, '')
    .replace(/[^a-z0-9]/g, '');
  const schoolAliases = { mississippivalley: 'mississippivalleystate', utrgv: 'utriograndevalley' };
  return schoolAliases[key] || key;
}

function scheduleDate(value) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  return match ? `${match[3]}-${match[1]}-${match[2]}` : '';
}

function opponentName(value) {
  return value.replace(/^@\s*/, '').replace(/^#\d+\s+/, '').split(/\s+@/)[0]
    .replace(/\s+\((?:\d{4}\b|[^)]*\b(?:championship|playoff|bowl)\b).*$/i, '').trim();
}

function sameDate(game, date) {
  const difference = Date.parse(game.gameday.slice(0, 10)) - Date.parse(date);
  return difference === 0 || difference === 86400e3;
}

/** Match teams conservatively; NCAA team IDs are season-specific, unlike ESPN IDs. */
function augmentSchedule(espn, scheduleRows, teamRows, season) {
  const directory = new Map(espn.directory);
  const ncaaTeams = new Map(teamRows.filter(row => digits(row.team_id)).map(row => [row.team_id, {
    name: row.team_name, division: row.division === '11' ? 'fbs' : row.division === '12' ? 'fcs' : '',
  }]));
  for (const row of scheduleRows) {
    if (digits(row.opponent_id) && !ncaaTeams.has(row.opponent_id)) {
      ncaaTeams.set(row.opponent_id, { name: opponentName(row.opponent), division: '' });
    }
  }
  const identities = new Map();
  for (const [id, ncaa] of ncaaTeams) {
    const matches = [...directory.values()].filter(team =>
      (!ncaa.division || team.division === ncaa.division) &&
      [team.name, team.shortName, team.abbreviation, ...team.aliases].some(alias => teamKey(alias) === teamKey(ncaa.name)));
    if (matches.length === 1) identities.set(id, matches[0].id);
  }
  const games = new Map(espn.games.map(game => [game.gameId, game]));
  const espnIds = new Map(scheduleRows.filter(row => digits(row.espn_game_id)).map(row => [row.contest_id, row.espn_game_id]));
  const byTeam = new Map();
  for (const game of games.values()) {
    for (const id of [game.homeTeam, game.awayTeam]) {
      if (!byTeam.has(id)) byTeam.set(id, []);
      byTeam.get(id).push(game);
    }
  }
  // Older seasons lack crosswalk IDs; a unique dated matchup with a confirmed opponent is sufficient.
  for (let pass = 0; pass < 2; pass++) {
    for (const row of scheduleRows) {
      for (const [known, other] of [[row.team_id, row.opponent_id], [row.opponent_id, row.team_id]]) {
        const team = identities.get(known);
        if (!team || identities.has(other) || !ncaaTeams.has(other)) continue;
        const sharedId = espnIds.get(row.contest_id);
        const score = num(known === row.team_id ? row.team_score : row.opponent_score);
        const matches = sharedId ? [games.get(`cfb-${sharedId}`)].filter(Boolean) :
          (byTeam.get(team) || []).filter(game => sameDate(game, scheduleDate(row.date)) &&
            (score == null || !game.completed || score === (game.homeTeam === team ? game.homeScore : game.awayScore)));
        const game = matches.length === 1 ? matches[0] : null;
        if (!game || !sameDate(game, scheduleDate(row.date))) continue;
        const opposite = team === game.homeTeam ? game.awayTeam : team === game.awayTeam ? game.homeTeam : null;
        if (opposite && (!ncaaTeams.get(other).division || ncaaTeams.get(other).division === directory.get(opposite)?.division)) {
          identities.set(other, opposite);
        }
      }
    }
  }
  for (const [id, ncaa] of ncaaTeams) {
    if (identities.has(id)) continue;
    const teamId = `cfb-ncaa-${id}`;
    identities.set(id, teamId);
    directory.set(teamId, {
      id: teamId, name: ncaa.name, shortName: ncaa.name, abbreviation: ncaa.name,
      nickname: '', conference: '', aliases: [ncaa.name], division: ncaa.division, fbs: ncaa.division === 'fbs',
    });
  }
  const augustEnd = Date.UTC(season, 7, 31);
  const lastSaturday = augustEnd - ((new Date(augustEnd).getUTCDay() + 1) % 7) * 86400e3;
  const weekOneStart = lastSaturday - 4 * 86400e3;
  const conflicts = new Set();
  const pairKey = (a, b) => [a, b].sort().join('/');
  const byTeams = new Map();
  const indexGame = game => {
    const key = pairKey(game.homeTeam, game.awayTeam);
    if (!byTeams.has(key)) byTeams.set(key, []);
    byTeams.get(key).push(game);
  };
  for (const game of games.values()) indexGame(game);
  for (const row of scheduleRows) {
    const gameday = scheduleDate(row.date);
    if (Number(row.season) !== season || !digits(row.contest_id) || !gameday ||
        !identities.has(row.team_id) || !identities.has(row.opponent_id) ||
        /cancel|postpon/i.test(row.result)) continue;
    const team = identities.get(row.team_id);
    const opponent = identities.get(row.opponent_id);
    if (team === opponent || (!selectable(directory.get(team)) && !selectable(directory.get(opponent)))) continue;
    const sharedId = espnIds.get(row.contest_id);
    const matches = (byTeams.get(pairKey(team, opponent)) || []).filter(game => sameDate(game, gameday));
    const gameId = sharedId ? `cfb-${sharedId}` : matches.length === 1 ? matches[0].gameId : `cfb-ncaa-${row.contest_id}`;
    let game = games.get(gameId);
    const away = row.opponent.startsWith('@');
    const homeTeam = away ? opponent : team;
    const awayTeam = away ? team : opponent;
    if (game && (!sameDate(game, gameday) || ![game.homeTeam, game.awayTeam].includes(team) ||
        ![game.homeTeam, game.awayTeam].includes(opponent) || (game.ncaa && game.ncaa.contestId !== row.contest_id))) {
      conflicts.add(gameId);
      continue;
    }
    if (!game) {
      const completed = ['W', 'L', 'T'].includes(row.outcome) && num(row.team_score) != null && num(row.opponent_score) != null;
      game = {
        gameId, season, gameType: /\b(?:championship|playoff|bowl)\b/i.test(row.opponent) ? 'POST' : 'REG',
        week: Math.max(0, 1 + Math.floor((Date.parse(gameday) - weekOneStart) / (7 * 86400e3))),
        gameday, neutralSite: !away && row.opponent.includes('@'), homeTeam, awayTeam,
        homeScore: completed ? num(away ? row.opponent_score : row.team_score) : null,
        awayScore: completed ? num(away ? row.team_score : row.opponent_score) : null, completed,
      };
      games.set(gameId, game);
      indexGame(game);
    } else if (!game.completed && ['W', 'L', 'T'].includes(row.outcome) &&
        num(row.team_score) != null && num(row.opponent_score) != null) {
      game.completed = true;
      game.homeScore = num(game.homeTeam === team ? row.team_score : row.opponent_score);
      game.awayScore = num(game.awayTeam === team ? row.team_score : row.opponent_score);
    }
    const teamName = ncaaTeams.get(row.team_id)?.name;
    const oppName = ncaaTeams.get(row.opponent_id)?.name;
    game.ncaa = {
      contestId: row.contest_id,
      homeName: game.homeTeam === team ? teamName : oppName,
      awayName: game.awayTeam === team ? teamName : oppName,
    };
  }
  const list = [...games.values()].sort((a, b) => a.gameday.localeCompare(b.gameday) || a.gameId.localeCompare(b.gameId));
  const used = new Set(list.flatMap(game => [game.homeTeam, game.awayTeam]));
  return { games: list, collegeTeams: [...directory.values()].filter(team => used.has(team.id))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  warning: conflicts.size ? `NCAA augmentation skipped for ${conflicts.size} conflicting schedule identities; ESPN data retained.` : '' };
}

function normalizeNcaaPlays(rows, game) {
  const team = name => {
    const key = teamKey(name);
    return key && key === teamKey(game.ncaa.homeName) ? game.homeTeam :
      key && key === teamKey(game.ncaa.awayName) ? game.awayTeam : '';
  };
  const seen = new Set();
  const list = [];
  let summaries = 0;
  for (const row of rows) {
    // These are synthesized drive summaries, not individual overtime snaps.
    if (yes(row.ot_synthesized)) { summaries++; continue; }
    if (!row.play_text || ['timeout', 'period_marker'].includes(row.orig_play_type)) continue;
    if (!digits(row.id_play)) throw new Error('Invalid NCAA play ID.');
    if (seen.has(row.id_play)) continue;
    seen.add(row.id_play);
    const posteam = team(row.pos_team);
    const defteam = team(row.def_pos_team);
    if (!posteam || !defteam || posteam === defteam) throw new Error(`Unmatched NCAA play teams for ${game.gameId}.`);
    const noPlay = yes(row.penalty_no_play) || row.orig_play_type === 'penalty';
    const sack = yes(row.sack) || row.orig_play_type === 'sack';
    const pass = yes(row.pass) || sack || row.orig_play_type === 'pass';
    const rush = yes(row.rush) || ['rush', 'kneel'].includes(row.orig_play_type);
    const kick = ['kickoff', 'punt', 'field_goal', 'extra_point'].includes(row.orig_play_type) ? row.orig_play_type : '';
    const twoPoint = row.orig_play_type === 'two_point';
    const td = !noPlay && yes(row.touchdown);
    const down = num(row.down);
    const incomplete = pass && !sack && !yes(row.completion) && !yes(row.int);
    const playType = noPlay ? 'no_play' : kick || (twoPoint ? 'other' : row.orig_play_type === 'kneel' ? 'qb_kneel' :
      pass ? 'pass' : rush ? 'run' : 'other');
    const flags = {
      penalty: yes(row.penalty_flag), touchdown: td, pass_touchdown: td && yes(row.pass_td),
      rush_touchdown: td && yes(row.rush_td), return_touchdown: td && !yes(row.pass_td) && !yes(row.rush_td),
      pass: !noPlay && pass, rush: !noPlay && rush, sack: !noPlay && sack,
      qb_kneel: row.orig_play_type === 'kneel', interception: !noPlay && yes(row.int),
      fumble_lost: !noPlay && yes(row.fumble_vec) && yes(row.turnover_vec) && !yes(row.int),
      safety: !noPlay && yes(row.safety), complete_pass: !noPlay && yes(row.completion),
      incomplete_pass: !noPlay && incomplete, special_teams_play: !!kick, two_point_attempt: twoPoint,
      first_down: !noPlay && (yes(row.firstD_by_yards) || yes(row.firstD_by_penalty)),
      fourth_down_failed: !noPlay && yes(row.downs_turnover),
      fourth_down_converted: !noPlay && down === 4 && !yes(row.turnover_vec) &&
        (yes(row.firstD_by_yards) || yes(row.firstD_by_penalty) || (td && num(row.score_pts) > 0)),
      punt_blocked: yes(row.punt_blocked),
    };
    const normalized = P.normalizePlay({
      game_id: game.gameId, posteam, defteam, desc: row.play_text, play_type: playType, qtr: row.period,
      time: num(row['clock.minutes']) != null && num(row['clock.seconds']) != null
        ? `${row['clock.minutes']}:${row['clock.seconds'].padStart(2, '0')}` : '',
      down, ydstogo: row.distance, yrdln: row.yard_line, drive: row.drive_number,
      yards_gained: noPlay || kick || twoPoint ? null : yes(row.int) || incomplete ? 0 : row.yards_gained,
      td_team: td ? num(row.score_pts) > 0 ? posteam : num(row.score_pts) < 0 ? defteam : '' : '',
      total_home_score: posteam === game.homeTeam ? row.pos_team_score : row.def_pos_team_score,
      total_away_score: posteam === game.awayTeam ? row.pos_team_score : row.def_pos_team_score,
      field_goal_result: kick === 'field_goal' ? yes(row.fg_made) ? 'made' :
        /blocked/i.test(row.play_type) ? 'blocked' : row.fg_made === 'false' ? 'missed' : '' : '',
      extra_point_result: kick === 'extra_point' ? row.play_type === 'Extra Point Good' ? 'good' :
        row.play_type === 'Extra Point Missed' ? 'failed' : /blocked/i.test(row.play_type) ? 'blocked' : '' : '',
      two_point_conv_result: twoPoint ? num(row.score_pts) === 2 ? 'success' : num(row.score_pts) === 0 ? 'failure' : '' : '',
      passer_player_name: row.passer_player_name, rusher_player_name: row.rusher_player_name,
      receiver_player_name: row.receiver_player_name, interception_player_name: row.interception_player_name,
      kicker_player_name: kick === 'kickoff' ? row.kickoff_player_name : row.fg_kicker_player_name,
      punter_player_name: row.punter_player_name, kickoff_returner_player_name: row.kickoff_returner_player_name,
      punt_returner_player_name: row.punt_returner_player_name,
      kick_distance: kick === 'kickoff' ? row.yds_kickoff : kick === 'punt' ? row.yds_punted : kick === 'field_goal' ? row.yds_fg : null,
      return_yards: kick === 'kickoff' ? row.yds_kickoff_return : kick === 'punt' ? row.yds_punt_return : row.yds_int_return,
      penalty_yards: row.yds_penalty, fixed_drive_result: row.drive_result,
      ...Object.fromEntries(Object.entries(flags).map(([key, value]) => [key, value ? 1 : 0])),
    });
    list.push({ ...normalized, playId: `ncaa-${row.id_play}`, yardsToGoal: num(row.yards_to_goal),
      goalToGo: yes(row.Goal_To_Go), wpa: null, dataSource: 'ncaa' });
  }
  return { plays: P.gamePlays(list), summaries };
}

module.exports = { augmentSchedule, normalizeNcaaPlays, selectable, NCAA_PBP_COLUMNS };

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { parseCSV } = require('../src/shared/csv');
const { DataService } = require('../src/main/data');
const { CollegeData } = require('../src/main/college-data');
const P = require('../src/shared/plays');
const A = require('../src/shared/analysis');
const teams = require('../src/shared/teams');
const reports = require('../src/shared/reports');

const teamCsv = `team_id,display_name,abbreviation,school,name,conference_short_name,is_fbs,division
2390,Miami Hurricanes,MIA,Miami,Hurricanes,ACC,true,fbs
193,Miami (OH) RedHawks,M-OH,Miami (OH),RedHawks,MAC,true,fbs
2415,Norfolk State Spartans,NORF,Norfolk State,Spartans,MEAC,false,fcs
301,Alcorn State Braves,ALC,Alcorn State,Braves,SWAC,false,fcs
`;
const scheduleCsv = `game_id,season,week,season_type,game_date,neutral_site,home_id,away_id,home_team,away_team,home_score,away_score,status
401999001,2026,1,3,2027-01-03T16:00Z,true,2390,193,Miami Hurricanes,Miami (OH) RedHawks,20,17,STATUS_FINAL
401999002,2026,0,2,2026-08-23T16:00Z,false,2390,2415,Miami Hurricanes,Norfolk State Spartans,27,0,STATUS_FINAL
401999003,2026,9,2,2026-10-25T16:00Z,false,193,2390,Miami (OH) RedHawks,0,0,STATUS_SCHEDULED
401999004,2026,4,2,2026-09-20T16:00Z,false,2415,301,Norfolk State Spartans,Alcorn State Braves,12,10,STATUS_FINAL
`;

const ncaaTeamsCsv = `team_id,team_name,division,season
1001,Miami (FL),11,2026
1002,Miami (OH),11,2026
1003,Norfolk St.,12,2026
1004,Alcorn State,12,2026
1005,Unique School,12,2026
`;
const ncaaScheduleCsv = `contest_id,team_id,opponent_id,date,opponent,result,outcome,team_score,opponent_score,espn_game_id,season
4001,1001,1002,01/03/2027,Miami (OH) @Neutral Stadium (2026 Bowl),W 20-17,W,20,17,401999001,2026
4002,1001,1003,08/23/2026,Norfolk St.,W 27-0,W,27,0,401999002,2026
4004,1003,1004,09/20/2026,Alcorn State,W 12-10,W,12,10,401999004,2026
4004,1004,1003,09/20/2026,@ Norfolk St.,L 10-12,L,10,12,401999004,2026
4005,1003,1005,09/26/2026,Unique School,W 14-7,W,14,7,401999005,2026
4005,1005,1003,09/26/2026,@ Norfolk St.,L 7-14,L,7,14,401999005,2026
4006,1005,1006,10/03/2026,Lincoln (PA),W 20-3,W,20,3,,2026
4007,1005,1003,10/10/2026,Norfolk St.,Canceled,,,,,2026
4008,1003,1005,12/05/2026,Unique School @Neutral Stadium (2026 NCAA Championship),W 10-7,W,10,7,,2026
`;

function csv(rows) {
  const header = [...new Set(rows.flatMap(row => Object.keys(row)))];
  return [header, ...rows.map(row => header.map(key => row[key] ?? ''))]
    .map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
}

function ncaaPlaysCsv() {
  const rows = [
    { orig_play_type: 'rush', play_type: 'Rush', play_text: 'Runner rushes for 3 yards', rush: 'true', yards_gained: 3, rusher_player_name: 'Runner' },
    { orig_play_type: 'pass', play_type: 'Interception Return Touchdown', play_text: 'Pass intercepted and returned 60 yards for a touchdown',
      pass: 'true', int: 'true', int_td: 'true', touchdown: 'true', turnover_vec: 'true', score_pts: -6, yards_gained: 0, yds_int_return: 60 },
    { orig_play_type: 'pass', play_type: 'Penalty', play_text: 'Pass incomplete, penalty, no play',
      pass: 'true', penalty_no_play: 'true', penalty_flag: 'true' },
    { orig_play_type: 'punt', play_type: 'Punt', play_text: 'Punter punts 40 yards, returned 12 yards', yds_punted: 40, yds_punt_return: 12 },
    { orig_play_type: 'sack', play_type: 'Sack', play_text: 'Quarterback sacked for a loss of 6 yards', sack: 'true', yards_gained: -6 },
    { orig_play_type: 'timeout', play_type: 'Timeout', play_text: 'Timeout' },
    { orig_play_type: 'ot_drive', play_type: 'Uncategorized Touchdown', play_text: 'Drive summary', ot_synthesized: 'true', touchdown: 'true' },
  ].map((row, i) => ({
    game_id: 4005, id_play: `4005000${i + 1}`, season: 2026, pos_team: 'Norfolk St.', def_pos_team: 'Unique School',
    period: 1, 'clock.minutes': '', 'clock.seconds': '', down: 3, distance: 3, yards_to_goal: 3,
    Goal_To_Go: 'true', drive_number: 1, score_pts: 0, pos_team_score: 0, def_pos_team_score: 0,
    ...row,
  }));
  rows.push({ ...rows[0], game_id: 4006, id_play: '40060001', pos_team: 'Unique School', def_pos_team: 'Lincoln (PA)' });
  rows.push({ ...rows[0], game_id: 4004, id_play: '40040001', def_pos_team: 'Alcorn State' });
  return csv(rows);
}

async function collegeFetch(url) {
  if (url.includes('/espn_cfb_teams/')) return new Response(teamCsv);
  if (url.includes('/espn_cfb_schedules/')) return new Response(scheduleCsv);
  if (url.includes('/ncaa_mfb_teams/')) return new Response(gzipSync(ncaaTeamsCsv));
  if (url.includes('/ncaa_mfb_schedule/')) return new Response(gzipSync(ncaaScheduleCsv));
  if (url.includes('/ncaa_mfb_pbp_cfbfastr/')) return new Response(gzipSync(ncaaPlaysCsv()));
  return new Response('', { status: 404 });
}

async function service(t, fetch, today = () => new Date(2027, 0, 10)) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'amp22-cfb-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const data = new DataService(dir, fetch);
  return new CollegeData(data.cached.bind(data), { today });
}

test('college schedules retain FBS/FCS matchups, dates, Week 0, and a searchable season team directory', async (t) => {
  const college = await service(t, collegeFetch);
  const { games, collegeTeams, defaultSelection, seasons } = await college.loadSchedule({ team: 'cfb-2390' });
  assert.deepEqual(seasons.slice(0, 2), [2026, 2025], 'January postseason belongs to the previous fall');
  assert.deepEqual(games.filter(g => !['cfb-401999005', 'cfb-ncaa-4006', 'cfb-ncaa-4008'].includes(g.gameId))
    .map(g => [g.gameId, g.gameType, g.week, g.homeScore, g.awayScore, g.completed]), [
    ['cfb-401999002', 'REG', 0, 27, 0, true],
    ['cfb-401999004', 'REG', 4, 12, 10, true],
    ['cfb-401999003', 'REG', 9, null, null, false],
    ['cfb-401999001', 'POST', 1, 20, 17, true],
  ]);
  assert.equal(games.at(-1).neutralSite, true);
  assert.deepEqual(defaultSelection, { season: 2026, team: 'cfb-2390', week: 1, gameId: 'cfb-401999001' });
  const fbs = collegeTeams.filter(t => t.fbs);
  assert.deepEqual(fbs.map(t => t.id).sort(), ['cfb-193', 'cfb-2390']);
  assert.deepEqual(fbs.filter(t => teams.matchesSearch(t.id, 'Miami mac')).map(t => t.id), ['cfb-193']);
  assert.deepEqual(fbs.filter(t => teams.matchesSearch(t.id, 'moh')).map(t => t.id), ['cfb-193']);
  assert.ok(teams.matchesSearch('BAL', 'Baltimore ravens'));
  assert.ok(!teams.matchesSearch('BAL', 'miami'));
});

test('college schedule falls back only when the default season has not been published', async (t) => {
  const college = await service(t, async url => {
    if (/_2027\.csv/.test(url)) return new Response('', { status: 404 });
    return collegeFetch(url);
  }, () => new Date(2027, 7, 1));
  const result = await college.loadSchedule();
  assert.equal(result.defaultSelection.season, 2026);
  assert.equal(result.seasons[0], 2026);
  assert.match(result.warning, /has not published the 2027 college schedule/);
  await assert.rejects(college.loadSchedule({ season: 2027 }), /HTTP 404/);
});

test('college plays preserve exact IDs and separate offensive gains from returns and nullified plays', async (t) => {
  const rawIds = ['401999001101854501', '401999001101854502', '401999001101854503', '401999001101854504', '401999001101854505', '401999001101854506'];
  const rows = [
    { 'type.text': 'Rush', text: 'Player rush for 3 yards', rush: true, yds_rushed: 3, EPA: 0, wpa: 0 },
    { 'type.text': 'Interception Return Touchdown', text: 'Pass intercepted and returned for a touchdown', pass: true,
      pass_attempt: true, int: true, touchdown: true, awayScore: 7, 'start.awayScore': 0, statYardage: 37, yds_int_return: 37 },
    { 'type.text': 'Penalty', text: 'Incomplete pass, penalty, no play', pass: true, pass_attempt: true, penalty_no_play: true, penalty_flag: true },
    { 'type.text': 'Timeout', text: 'Timeout' },
    { 'type.text': 'Pass Incompletion', text: 'Pass incomplete', pass: true, pass_attempt: true, statYardage: 0, EPA: -0.5, wpa: -0.01 },
    { 'type.text': 'Passing Touchdown', text: 'Pass complete for a touchdown (kick good)', pass: true, pass_attempt: true,
      completion: true, touchdown: true, pass_td: true, xp_attempt: true, yds_receiving: 3, homeScore: 7, 'start.homeScore': 0 },
  ].map((row, i) => `{"id":${rawIds[i]},${JSON.stringify({
    homeTeamId: 2390, awayTeamId: 193, pos_team: 2390, def_pos_team: 193,
    down: 3, distance: 3, 'start.yardsToEndzone': 3, 'start.possessionText': 'M-OH 3',
    period: 6, 'clock.displayValue': '0:00', 'drive.id': '4019990011', ...row,
  }).slice(1)}`);
  const json = `{"gameId":401999001,"season":2026,"plays":[${rows.join(',')}]}`;
  let online = true;
  const college = await service(t, async url => {
    if (!online) throw new Error('Offline');
    return url.endsWith('/401999001.json') ? new Response(json) : new Response('', { status: 404 });
  });
  const gameId = 'cfb-401999001';
  const { plays } = await college.loadGamePlays(2026, gameId);
  assert.deepEqual(plays.map(p => p.playId), rawIds.filter((_id, index) => index !== 3));
  assert.deepEqual(plays.map(p => [p.playType, p.yards, p.flags.incomplete_pass, p.flags.special_teams_play]), [
    ['run', 3, false, false], ['pass', 0, false, false], ['no_play', null, false, false],
    ['pass', 0, true, false], ['pass', 3, false, false],
  ]);
  assert.equal(P.downDistance(plays[0]), '3rd & Goal');
  assert.equal(P.clockLabel(plays[0]), 'OT2 0:00');
  assert.equal(plays[1].returnYards, 37);
  assert.equal(plays[1].tdTeam, 'cfb-193');
  assert.equal(plays[1].epa, null);
  assert.equal(plays[0].wpa, 0);
  assert.equal(plays[0].onField, undefined);
  assert.equal(A.summarize(plays, { side: 'offense', team: 'cfb-2390', group: 'all', split: 'none' }).rows[0].conversion, 0.5);
  const csv = reports.analysisCsv({ plays, matchup: 'College fixture' });
  assert.match(csv, /"Game ID"/);
  assert.match(csv, /"401999001101854502"/);
  assert.match(csv, /"WPA \(percentage points\)"/);
  assert.match((await college.loadGamePlays(2026, 'cfb-401999999')).warning, /not published/);
  online = false;
  const stale = await college.loadGamePlays(2026, gameId, { force: true });
  assert.deepEqual(stale.plays, plays);
  assert.match(stale.warning, /cached data.*Offline/);
});

test('college schedules merge NCAA-only games once and keep searchable FCS teams and lower-division opponents', async (t) => {
  const college = await service(t, collegeFetch);
  const result = await college.loadSchedule({ team: 'cfb-2415' });
  assert.equal(result.warning, '');
  assert.equal(new Set(result.games.map(game => game.gameId)).size, result.games.length);
  assert.equal(result.games.length, 7);
  assert.equal(result.collegeTeams.filter(team => team.name.startsWith('Miami')).length, 2, 'shared-game identity resolves Miami (FL)');
  assert.equal(result.defaultSelection.team, 'cfb-2415', 'FCS selection is restored');
  assert.ok(result.collegeTeams.some(team => team.id === 'cfb-ncaa-1005' && team.division === 'fcs'));
  assert.ok(teams.matchesSearch('cfb-2415', 'FCS MEAC'));
  const game = result.games.find(game => game.gameId === 'cfb-401999004');
  assert.equal(game.ncaa.contestId, '4004');
  assert.equal(game.homeTeam, 'cfb-2415');
  assert.equal(game.week, 4, 'ESPN scheduling metadata wins');
  const added = result.games.find(game => game.gameId === 'cfb-401999005');
  assert.equal(added.week, 5);
  const postseason = result.games.find(game => game.gameId === 'cfb-ncaa-4008');
  assert.equal(postseason.gameType, 'POST');
  assert.equal(postseason.neutralSite, true);
  const lower = result.games.find(game => game.gameId === 'cfb-ncaa-4006');
  assert.equal(teams.teamName(lower.awayTeam), 'Lincoln (PA)', 'state qualifiers must not be stripped');
  assert.ok(!result.collegeTeams.find(team => team.id === lower.awayTeam).division);
});

test('schedule matching handles missing crosswalk IDs and UTC midnight without duplicate games, and fills final scores', async t => {
  const extra = '4003,1002,1001,10/25/2026,Miami (FL),W 16-10,W,16,10,,2026\n';
  const college = await service(t, async url => {
    if (url.includes('/espn_cfb_schedules/')) return new Response(scheduleCsv.replace('2027-01-03T16:00Z', '2027-01-04T02:00Z'));
    if (url.includes('/ncaa_mfb_schedule/')) {
      return new Response(gzipSync(ncaaScheduleCsv.replace('12,10,401999004', '12,10,') + extra));
    }
    return collegeFetch(url);
  });
  const result = await college.loadSchedule({ season: 2026 });
  assert.equal(result.warning, '');
  assert.equal(result.games.length, 7);
  const updated = result.games.find(game => game.gameId === 'cfb-401999003');
  assert.equal(updated.ncaa.contestId, '4003');
  assert.equal(updated.completed, true);
  assert.deepEqual([updated.homeScore, updated.awayScore], [16, 10]);
  assert.equal(result.games.find(game => game.gameId === 'cfb-401999001').ncaa.contestId, '4001');
});

test('a conflicting NCAA crosswalk cannot attach another game or displace its ESPN schedule', async t => {
  const college = await service(t, async url => {
    if (url.includes('/ncaa_mfb_schedule/')) return new Response(gzipSync(
      ncaaScheduleCsv.replaceAll('14,7,401999005', '14,7,401999004').replaceAll('7,14,401999005', '7,14,401999004')));
    return collegeFetch(url);
  });
  const result = await college.loadSchedule({ season: 2026 });
  assert.match(result.warning, /conflicting schedule identities/);
  const original = result.games.find(game => game.gameId === 'cfb-401999004');
  assert.equal(original.ncaa.contestId, '4004');
  assert.deepEqual([original.homeTeam, original.awayTeam], ['cfb-2415', 'cfb-301']);
});

test('older NCAA schedules without an ESPN crosswalk column still resolve schools and deduplicate games', async t => {
  const oldSchema = csv(parseCSV(ncaaScheduleCsv).rows.map(({ espn_game_id, ...row }) => row));
  const college = await service(t, async url => url.includes('/ncaa_mfb_schedule/')
    ? new Response(gzipSync(oldSchema)) : collegeFetch(url));
  const result = await college.loadSchedule({ season: 2026 });
  assert.equal(result.warning, '');
  assert.equal(result.games.length, 7);
  assert.equal(result.collegeTeams.filter(team => team.name.startsWith('Miami')).length, 2);
  assert.equal(result.games.find(game => game.gameId === 'cfb-401999001').ncaa.contestId, '4001');
});

test('NCAA fallback is automatic, source-labelled, cached across games, and preserves missing metrics', async (t) => {
  const requests = [];
  let online = true;
  const college = await service(t, async url => {
    requests.push(url);
    if (!online) throw new Error('Offline');
    return collegeFetch(url);
  });
  await college.loadSchedule({ season: 2026 });
  const [result, lower] = await Promise.all([
    college.loadGamePlays(2026, 'cfb-401999005'),
    college.loadGamePlays(2026, 'cfb-ncaa-4006'),
  ]);
  assert.equal(result.source, 'ncaa');
  assert.match(result.warning, /Using NCAA.*EPA\/WPA/);
  assert.match(result.warning, /1 overtime drive summaries omitted/);
  assert.equal(result.plays.length, 5);
  assert.deepEqual(result.plays.map(play => [play.playType, play.yards]), [
    ['run', 3], ['pass', 0], ['no_play', null], ['punt', null], ['pass', -6],
  ]);
  assert.equal(result.plays[0].playId, 'ncaa-40050001');
  assert.equal(result.plays[0].time, '', 'do not invent missing clocks');
  assert.ok(result.plays.every(play => play.epa === null && play.wpa === null && play.airYards === null));
  assert.equal(result.plays[1].returnYards, 60);
  assert.equal(result.plays[1].tdTeam, 'cfb-ncaa-1005');
  assert.equal(result.plays[2].flags.incomplete_pass, false);
  assert.equal(result.plays[3].kickDistance, 40);
  assert.equal(result.plays[3].returnYards, 12);
  assert.equal(result.plays[4].flags.sack, true);
  assert.equal(result.plays[4].flags.incomplete_pass, false);
  assert.equal(lower.plays[0].posteam, 'cfb-ncaa-1005');
  assert.equal(requests.filter(url => url.includes('/ncaa_mfb_pbp_cfbfastr/')).length, 1, 'one season download even with concurrent games');
  assert.ok(!requests.some(url => url.includes('/final/4006.json')), 'NCAA-only IDs are not sent to ESPN');
  const exported = reports.analysisCsv({ plays: result.plays, matchup: 'FCS fixture' });
  assert.match(exported, /ncaa-40050001/);
  online = false;
  const offline = await college.loadGamePlays(2026, 'cfb-401999005', { force: true });
  assert.deepEqual(offline.plays, result.plays);
  assert.match(offline.warning, /cached data.*Offline/);
});

test('rich ESPN plays win without fetching NCAA plays; empty or failed ESPN games fall back with diagnostics', async (t) => {
  for (const mode of ['rich', 'empty', 'failure']) {
    await t.test(mode, async t => {
      let bulkLoads = 0;
      const college = await service(t, async url => {
        if (url.includes('/ncaa_mfb_pbp_cfbfastr/')) bulkLoads++;
        if (url.endsWith('/401999004.json')) {
          if (mode === 'failure') return new Response('', { status: 503 });
          return new Response(JSON.stringify({ gameId: 401999004, season: 2026, plays: mode === 'empty' ? [] : [{
            id: '401999004101854501', homeTeamId: 2415, awayTeamId: 301, pos_team: 2415, def_pos_team: 301,
            text: 'Runner rushes', 'type.text': 'Rush', rush: true, yds_rushed: 3, EPA: 0.4, wpa: 0,
          }] }));
        }
        return collegeFetch(url);
      });
      await college.loadSchedule({ season: 2026 });
      const game = college.schedules.get(2026).games.find(game => game.gameId === 'cfb-401999004');
      const result = await college.loadGamePlays(2026, game.gameId);
      assert.equal(result.source, mode === 'rich' ? 'espn' : 'ncaa');
      assert.equal(bulkLoads, mode === 'rich' ? 0 : 1);
      if (mode === 'rich') assert.equal(result.plays[0].epa, 0.4);
      if (mode === 'failure') assert.match(result.warning, /HTTP 503/);
      if (mode === 'empty') assert.match(result.warning, /No usable ESPN-derived/);
    });
  }
});

test('either schedule source remains usable when the other fails, with explicit reduced-coverage notices', async t => {
  for (const failedSource of ['espn', 'ncaa']) {
    await t.test(failedSource, async t => {
      const college = await service(t, async url => {
        if (url.includes(`/${failedSource === 'espn' ? 'espn_cfb' : 'ncaa_mfb'}_`)) return new Response('', { status: 503 });
        return collegeFetch(url);
      });
      const result = await college.loadSchedule({ season: 2026 });
      assert.ok(result.games.length);
      assert.match(result.warning, /schedule unavailable.*HTTP 503/);
      assert.ok(result.collegeTeams.some(team => team.division === 'fcs'));
    });
  }
});

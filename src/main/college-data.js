'use strict';

const fs = require('node:fs/promises');
const { promisify } = require('node:util');
const gunzip = promisify(require('node:zlib').gunzip);
const { parseCSV } = require('../shared/csv');
const { isoDate } = require('../shared/schedule');
const P = require('../shared/plays');
const teams = require('../shared/teams');
const { augmentSchedule, normalizeNcaaPlays, selectable, NCAA_PBP_COLUMNS } = require('./ncaa-data');

const RELEASES = 'https://github.com/sportsdataverse/sportsdataverse-data/releases/download';
const GAMES = 'https://raw.githubusercontent.com/sportsdataverse/cfbfastR-cfb-raw/main/cfb/json/final';
const HOUR = 3600e3;
const FIRST_SEASON = 2004;
const collegeId = (id) => `cfb-${id}`;
const number = (v) => Number.isFinite(v) ? v : null;
const score = (v) => /^\d+$/.test(v) ? Number(v) : null;
const notFound = (error) => error.message.includes(`HTTP 404 for ${RELEASES}/`);

function collegeSeasons(today) {
  const latest = today.getFullYear() - (today.getMonth() < 7 ? 1 : 0);
  return Array.from({ length: latest - FIRST_SEASON + 1 }, (_, i) => latest - i);
}

function parseSchedule(scheduleRows, teamRows, season) {
  const directory = new Map(teamRows.filter(t => /^\d+$/.test(t.team_id)).map(t => [t.team_id, {
    id: collegeId(t.team_id),
    name: t.display_name,
    shortName: t.school || t.short_display_name,
    abbreviation: t.abbreviation,
    nickname: t.name,
    conference: t.conference_short_name || t.conference_name,
    aliases: [t.school, t.short_display_name, t.location, t.alt_name1, t.alt_name2, t.alt_name3].filter(Boolean),
    fbs: t.is_fbs === 'true',
    division: t.is_all_star === 'true' || t.is_exhibition === 'true' ? '' : t.division || (t.is_fbs === 'true' ? 'fbs' : ''),
  }]));
  const games = [];
  const used = new Map();
  for (const row of scheduleRows) {
    if (Number(row.season) !== season || !/^\d+$/.test(row.game_id) || !/^\d+$/.test(row.week) ||
        !/^\d+$/.test(row.home_id) || !/^\d+$/.test(row.away_id) ||
        (!selectable(directory.get(row.home_id)) && !selectable(directory.get(row.away_id))) ||
        ['STATUS_CANCELED', 'STATUS_POSTPONED'].includes(row.status)) continue;
    for (const side of ['home', 'away']) {
      const id = row[`${side}_id`];
      used.set(id, {
        ...directory.get(id),
        id: collegeId(id),
        name: directory.get(id)?.name || row[`${side}_team`] || row[`${side}_abbreviation`] || collegeId(id),
        abbreviation: directory.get(id)?.abbreviation || row[`${side}_abbreviation`],
      });
    }
    const completed = row.status === 'STATUS_FINAL';
    games.push({
      gameId: collegeId(row.game_id),
      season,
      gameType: row.season_type === '3' ? 'POST' : 'REG',
      week: Number(row.week),
      gameday: row.game_date || '',
      neutralSite: row.neutral_site === 'true',
      homeTeam: collegeId(row.home_id),
      awayTeam: collegeId(row.away_id),
      homeScore: completed ? score(row.home_score) : null,
      awayScore: completed ? score(row.away_score) : null,
      completed,
    });
  }
  games.sort((a, b) => a.gameday.localeCompare(b.gameday) || a.gameId.localeCompare(b.gameId));
  const collegeTeams = [...used.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return { games, collegeTeams, directory: new Map([...directory.values()].map(team => [team.id, team])) };
}

function normalizePlays(feed, gameId) {
  const validIds = new Set([String(feed.plays[0]?.homeTeamId), String(feed.plays[0]?.awayTeamId)]);
  const team = (id) => validIds.has(String(id)) && /^\d+$/.test(id) ? collegeId(id) : '';
  const driveNumbers = new Map();
  const seen = new Set();
  const list = [];
  for (const row of feed.plays) {
    const label = row['type.text'] || '';
    const desc = row.text || row.cleaned_text || '';
    if (!desc || /^(?:Timeout|End |Coin Toss|Two-Minute (?:Warning|Timeout))/i.test(label)) continue;

    const playId = row.play_id ?? row.id;
    if (typeof playId !== 'string' || !/^\d+$/.test(playId)) throw new Error('Invalid cfbfastR play ID.');
    if (seen.has(playId)) continue;
    seen.add(playId);

    const penalty = row.penalty_flag || row.isPenalty;
    const noPlay = row.penalty_no_play || row.penalty_negated_play || (penalty && !row.play);
    const td = row.touchdown === true;
    const twoPoint = !td && (/two.point|2.point/i.test(label) || /^(?:success|failure|failed)$/.test(row.two_point_conv_result));
    const kick = row.kickoff_play ? 'kickoff' : row.punt_play ? 'punt' : row.fg_attempt ? 'field_goal' :
      !td && !twoPoint && row.xp_attempt ? 'extra_point' : '';
    const spike = /\bspik(?:e[sd]?|ing)\b/i.test(label) || /^.+\bspik(?:es|ed) the ball\b/i.test(desc);
    const kneel = row.kneel_down || /\bkneel/i.test(label);
    const playType = noPlay ? 'no_play' : kick || (kneel ? 'qb_kneel' : spike ? 'qb_spike' :
      row.pass || row.sack ? 'pass' : row.rush ? 'run' : twoPoint || row.play ? 'other' : '');
    if (!playType) continue;

    const posteam = team(row.pos_team);
    const defteam = team(row.def_pos_team);
    const driveId = row['drive.id'];
    if (driveId && !driveNumbers.has(driveId)) driveNumbers.set(driveId, driveNumbers.size + 1);
    const down = number(row.down ?? row['start.down']);
    const distance = number(row.distance ?? row['start.distance']);
    const rawYardsToGoal = number(row['start.yardsToEndzone']);
    const yardsToGoal = rawYardsToGoal > 0 && rawYardsToGoal <= 100 ? rawYardsToGoal : null;
    const int = row.int === true;
    const complete = row.completion === true;
    const gainedPoints = (side) => number(row[`${side}Score`]) != null && number(row[`start.${side}Score`]) != null
      ? row[`${side}Score`] - row[`start.${side}Score`] : null;
    const tdTeam = !td ? '' : gainedPoints('home') >= 6 ? team(row.homeTeamId) :
      gainedPoints('away') >= 6 ? team(row.awayTeamId) : '';
    const offensiveTd = td && (tdTeam && posteam ? tdTeam === posteam : !int && !row.fumble_lost);
    const flags = {
      penalty, touchdown: td, pass_touchdown: row.pass_td, rush_touchdown: row.rush_td,
      return_touchdown: td && !(row.pass_td || row.rush_td),
      pass: !noPlay && (row.pass || row.sack || spike), rush: !noPlay && (row.rush || kneel),
      sack: row.sack, qb_spike: spike, qb_kneel: kneel, qb_scramble: row.rush && /\bscrambl/i.test(desc),
      interception: int, fumble_lost: row.fumble_lost, safety: row.safety,
      complete_pass: complete, incomplete_pass: !noPlay && (spike || (row.pass_attempt && !complete && !int && !row.sack)),
      special_teams_play: !!kick, two_point_attempt: twoPoint,
      first_down: row.first_down_earned, fourth_down_failed: row.downs_turnover,
      fourth_down_converted: down === 4 && (row.first_down_earned || offensiveTd) && !noPlay && !int && !row.fumble_lost,
      touchback: row.kickoff_tb || row.punt_tb, punt_blocked: row.punt_blocked,
    };
    const yards = noPlay ? null : row.sack ? number(row.yds_sacked) ?? number(row.statYardage) :
      playType === 'run' || playType === 'qb_kneel' ? number(row.yds_rushed) ?? (row.fumble_lost ? null : number(row.statYardage)) :
      playType === 'pass' ? (int ? 0 : complete ? number(row.yds_receiving) ?? (row.fumble_lost ? null : number(row.statYardage)) :
        flags.incomplete_pass ? 0 : null) : null;
    const normalized = P.normalizePlay({
      game_id: gameId, posteam, defteam, desc, play_type: playType, qtr: row.period ?? row['period.number'],
      time: row['clock.displayValue'], down, ydstogo: distance, yrdln: row['start.possessionText'],
      yards_gained: yards, air_yards: row.air_yards, epa: row.EPA, drive: driveNumbers.get(driveId),
      td_team: tdTeam, total_home_score: row.homeScore, total_away_score: row.awayScore,
      field_goal_result: row.field_goal_result, extra_point_result: kick === 'extra_point' ? row.extra_point_result : '',
      two_point_conv_result: twoPoint ? row.two_point_conv_result : '',
      passer_player_name: row.passer_player_name, rusher_player_name: row.rusher_player_name,
      receiver_player_name: row.receiver_player_name, sack_player_name: row.sack_player_name || row.sack_player_name2,
      interception_player_name: row.interception_player_name, punter_player_name: row.punter_player_name,
      kicker_player_name: kick === 'kickoff' ? row.kickoff_player_name : kick === 'extra_point' ? row.xp_kicker_player_name : row.fg_kicker_player_name,
      kickoff_returner_player_name: row.kickoff_returner_player_name, punt_returner_player_name: row.punt_returner_player_name,
      fumbled_1_player_name: row.fumble_player_name, fumble_recovery_1_player_name: row.fumble_recovered_player_name,
      fumble_recovery_1_team: team(row.fumble_recovery_team),
      kick_distance: kick === 'kickoff' ? row.yds_kickoff : kick === 'punt' ? row.yds_punted : row.yds_fg,
      return_yards: kick === 'kickoff' ? row.yds_kickoff_return : kick === 'punt' ? row.yds_punt_return : row.yds_int_return ?? row.yds_fumble_return,
      penalty_team: teams.abbreviation(team(row.penalty_team_id)), penalty_player_name: row.penalty_player_name,
      penalty_yards: row.yds_penalty, penalty_type: row.penalty_detail,
      drive_play_count: row['drive.offensivePlays'], ydsnet: row['drive.yards'],
      drive_time_of_possession: row['drive.timeElapsed.displayValue'], fixed_drive_result: row['drive.displayResult'],
      ...Object.fromEntries(Object.entries(flags).map(([k, v]) => [k, v ? 1 : 0])),
    });
    list.push({
      ...normalized, playId, yardsToGoal, goalToGo: down > 0 && distance != null && yardsToGoal === distance,
      wpa: number(row.wpa), dataSource: 'espn',
    });
  }
  return P.gamePlays(list);
}

class CollegeData {
  constructor(cache, { today = () => new Date() } = {}) {
    this.cache = cache;
    this.today = today;
    this.schedules = new Map();
    this.ncaaPlays = new Map();
    this.ncaaLoads = new Map();
  }

  async loadCsv(tag, name, maxAge, force, required) {
    const file = await this.cache(`${RELEASES}/${tag}/${name}`, name, maxAge, force, { timeoutMs: 20000 });
    const buffer = await fs.readFile(file.path);
    const text = (name.endsWith('.gz') ? await gunzip(buffer) : buffer).toString('utf8');
    const table = parseCSV(text);
    if (required.some(column => !table.header.includes(column))) throw new Error(`Unexpected columns in ${name}.`);
    return { ...table, warning: file.warning };
  }

  async loadSeason(season, force, current) {
    const maxAge = current ? 12 * HOUR : 30 * 24 * HOUR;
    const sources = await Promise.allSettled([
      Promise.all([
        this.loadCsv('espn_cfb_schedules', `cfb_schedule_${season}.csv`, maxAge, force, ['game_id', 'home_id', 'away_id', 'season']),
        this.loadCsv('espn_cfb_teams', `cfb_teams_${season}.csv`, maxAge, force, ['team_id', 'display_name', 'is_fbs']),
      ]),
      season >= 2013 ? Promise.all([
        this.loadCsv('ncaa_mfb_schedule', `ncaa_mfb_schedule_${season}.csv.gz`, maxAge, force,
          ['contest_id', 'team_id', 'opponent_id', 'date', 'season']),
        this.loadCsv('ncaa_mfb_teams', `ncaa_mfb_teams_${season}.csv.gz`, maxAge, force, ['team_id', 'team_name', 'division']),
      ]) : Promise.resolve([]),
    ]);
    const warnings = [];
    for (const [i, source] of sources.entries()) {
      if (source.status === 'fulfilled') warnings.push(...source.value.map(file => file.warning));
      else warnings.push(`${i === 0 ? 'ESPN-derived' : 'NCAA'} college schedule unavailable (${source.reason.message}).`);
    }
    const espn = sources[0].status === 'fulfilled' ? parseSchedule(sources[0].value[0].rows, sources[0].value[1].rows, season)
      : { games: [], collegeTeams: [], directory: new Map() };
    const ncaa = sources[1].status === 'fulfilled' ? sources[1].value : [];
    const data = ncaa.length ? augmentSchedule(espn, ncaa[0].rows, ncaa[1].rows, season) : espn;
    if (data.warning) warnings.push(data.warning);
    if (!data.games.length || !data.collegeTeams.some(selectable)) {
      const failures = sources.filter(source => source.status === 'rejected');
      const unpublished = failures.every(source => notFound(source.reason));
      throw Object.assign(new Error(`No college schedule found for ${season}. ${warnings.filter(Boolean).join(' ')}`),
        { code: unpublished ? 'NO_COLLEGE_GAMES' : 'COLLEGE_SCHEDULE_FAILED' });
    }
    const result = { games: data.games, collegeTeams: data.collegeTeams, warning: warnings.filter(Boolean).join(' · ') };
    this.schedules.set(season, result);
    return result;
  }

  async loadSchedule({ season, team, force } = {}) {
    const now = this.today();
    const seasons = collegeSeasons(now);
    const requested = season;
    season ??= seasons[0];
    if (!seasons.includes(season)) throw new Error('Invalid college football season.');
    let data;
    try {
      data = await this.loadSeason(season, force, season === seasons[0]);
    } catch (error) {
      if (requested != null || seasons.length < 2 || error.code !== 'NO_COLLEGE_GAMES') throw error;
      const unpublished = seasons.shift();
      season = seasons[0];
      data = await this.loadSeason(season, force, true);
      data.warning = [`cfbfastR has not published the ${unpublished} college schedule yet.`, data.warning].filter(Boolean).join(' · ');
    }
    const { games, collegeTeams, warning } = data;
    teams.registerCollege(collegeTeams);
    const selected = collegeTeams.find(t => selectable(t) && t.id === team) ||
      collegeTeams.find(t => t.division === 'fbs') || collegeTeams.find(selectable);
    const teamGames = games.filter(g => g.homeTeam === selected.id || g.awayTeam === selected.id);
    const game = teamGames.findLast(g => g.completed && g.gameday.slice(0, 10) <= isoDate(now)) || teamGames[0];
    return { games, collegeTeams, seasons,
      defaultSelection: { season, team: selected.id, week: game.week, gameId: game.gameId },
      warning };
  }

  async loadNcaaPlays(season, { force } = {}) {
    if (this.ncaaLoads.has(season)) return this.ncaaLoads.get(season);
    const loading = (async () => {
      const name = `ncaa_mfb_pbp_cfbfastr_${season}.csv.gz`;
      const file = await this.cache(`${RELEASES}/ncaa_mfb_pbp_cfbfastr/${name}`, name,
        season === collegeSeasons(this.today())[0] ? 6 * HOUR : 30 * 24 * HOUR, force, { timeoutMs: 120000 });
      const { mtimeMs } = await fs.stat(file.path);
      let data = this.ncaaPlays.get(season);
      if (!data || data.mtimeMs !== mtimeMs) {
        const text = (await gunzip(await fs.readFile(file.path))).toString('utf8');
        const games = new Map();
        const { header } = parseCSV(text, { columns: NCAA_PBP_COLUMNS, onRow: row => {
          if (Number(row.season) !== season) return;
          if (!games.has(row.game_id)) games.set(row.game_id, []);
          games.get(row.game_id).push(row);
        } });
        if (['game_id', 'id_play', 'pos_team', 'def_pos_team', 'play_text', 'season'].some(column => !header.includes(column))) {
          throw new Error('Unexpected NCAA play-by-play columns.');
        }
        data = { mtimeMs, games };
        this.ncaaPlays.clear();
        this.ncaaPlays.set(season, data);
      }
      return { data, warning: file.warning };
    })();
    this.ncaaLoads.set(season, loading);
    try { return await loading; }
    finally { this.ncaaLoads.delete(season); }
  }

  async loadGamePlays(season, gameId, { force, forceSeason = force } = {}) {
    const id = /^cfb-(?:(ncaa)-)?(\d{1,12})$/.exec(gameId);
    const seasons = collegeSeasons(this.today());
    if (!id || !seasons.includes(season)) throw new Error('Invalid college football game.');
    const rawId = id[2];
    const maxAge = season === seasons[0] ? 6 * HOUR : 30 * 24 * HOUR;
    const warnings = [];
    if (!id[1]) {
      try {
        const file = await this.cache(`${GAMES}/${rawId}.json`, `${gameId}.json`, maxAge, force, { timeoutMs: 20000 });
        // cfbfastR sometimes serializes provider IDs as integers beyond JavaScript's safe range.
        const feed = JSON.parse(await fs.readFile(file.path, 'utf8'), (key, value, context) =>
          (key === 'id' || key === 'play_id') && typeof value === 'number' ? context.source : value);
        if (String(feed.gameId) !== rawId || feed.season !== season || !Array.isArray(feed.plays)) {
          throw new Error('Unexpected game data from cfbfastR.');
        }
        const plays = normalizePlays(feed, gameId);
        const knownGame = this.schedules.get(season)?.games.find(game => game.gameId === gameId);
        if (knownGame && plays.some(play => [play.posteam, play.defteam].some(team =>
          team && ![knownGame.homeTeam, knownGame.awayTeam].includes(team)))) {
          throw new Error('ESPN play teams do not match the college schedule.');
        }
        if (plays.length) return { plays, warning: file.warning || '', source: 'espn' };
        warnings.push('No usable ESPN-derived play-by-play.');
      } catch (error) {
        if (!error.message.includes(`HTTP 404 for ${GAMES}/${rawId}.json`)) {
          warnings.push(`ESPN-derived play-by-play unavailable (${error.message}).`);
        }
      }
    }
    if (season < 2013) return { plays: [], warning: [...warnings, 'cfbfastR has not published play-by-play for this game.'].join(' ') };
    try {
      const schedule = this.schedules.get(season) || await this.loadSeason(season, false, season === seasons[0]);
      const game = schedule.games.find(game => game.gameId === gameId);
      if (game?.ncaa) {
        const { data, warning } = await this.loadNcaaPlays(season, { force: forceSeason });
        const { plays, summaries } = normalizeNcaaPlays(data.games.get(game.ncaa.contestId) || [], game);
        if (warning) warnings.push(warning);
        if (plays.length) {
          warnings.push('Using NCAA play-by-play via cfbfastR; EPA/WPA and some player details are unavailable.');
          if (summaries) warnings.push(`${summaries} overtime drive summaries omitted because individual snaps are unavailable.`);
          return { plays, warning: warnings.join(' '), source: 'ncaa' };
        }
      }
      if (schedule.warning) warnings.push(schedule.warning);
    } catch (error) {
      warnings.push(`NCAA play-by-play unavailable (${error.message}).`);
    }
    return { plays: [], warning: [...warnings, 'cfbfastR has not published usable play-by-play for this game.'].join(' ') };
  }
}

module.exports = { CollegeData };

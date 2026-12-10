/**
 * teamsData.ts
 *
 * League structure (conference → division → teams) for `teams` pages, keyed
 * by bookId.
 */

export interface Division {
  name: string;
  teams: string[];
}

export interface Conference {
  /** Full name, e.g. "Eastern Conference". */
  name: string;
  /** Short label for tight spots, e.g. "EAST". */
  short: string;
  divisions: Division[];
}

const nflConferences: Conference[] = [
  {
    name: 'AFC',
    short: 'AFC',
    divisions: [
      { name: 'North', teams: ['Ravens', 'Bengals', 'Browns', 'Steelers'] },
      { name: 'East', teams: ['Bills', 'Dolphins', 'Patriots', 'Jets'] },
      { name: 'South', teams: ['Texans', 'Colts', 'Jaguars', 'Titans'] },
      { name: 'West', teams: ['Broncos', 'Chiefs', 'Raiders', 'Chargers'] },
    ],
  },
  {
    name: 'NFC',
    short: 'NFC',
    divisions: [
      { name: 'North', teams: ['Bears', 'Lions', 'Packers', 'Vikings'] },
      { name: 'East', teams: ['Cowboys', 'Giants', 'Eagles', 'Commanders'] },
      { name: 'South', teams: ['Falcons', 'Panthers', 'Saints', 'Buccaneers'] },
      { name: 'West', teams: ['Cardinals', 'Rams', '49ers', 'Seahawks'] },
    ],
  },
];

const nbaConferences: Conference[] = [
  {
    name: 'Eastern Conference',
    short: 'East',
    divisions: [
      { name: 'Atlantic', teams: ['Celtics', 'Nets', 'Knicks', '76ers', 'Raptors'] },
      { name: 'Central', teams: ['Bulls', 'Cavaliers', 'Pistons', 'Pacers', 'Bucks'] },
      { name: 'Southeast', teams: ['Hawks', 'Hornets', 'Heat', 'Magic', 'Wizards'] },
    ],
  },
  {
    name: 'Western Conference',
    short: 'West',
    divisions: [
      { name: 'Northwest', teams: ['Nuggets', 'Timberwolves', 'Thunder', 'Trail Blazers', 'Jazz'] },
      { name: 'Pacific', teams: ['Warriors', 'Clippers', 'Lakers', 'Suns', 'Kings'] },
      { name: 'Southwest', teams: ['Mavericks', 'Rockets', 'Grizzlies', 'Pelicans', 'Spurs'] },
    ],
  },
];

export function getConferences(bookId: string): Conference[] {
  return bookId === 'nba' ? nbaConferences : nflConferences;
}

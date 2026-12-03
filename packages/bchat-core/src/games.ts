export type GameKind = 'tic-tac-toe' | 'connect-four';
export type Mark = 'X' | 'O';
export type Round = { type: GameKind; board: (null | Mark)[]; turn: Mark; winner: null | Mark | 'draw'; winning: number[] };
export type GameSession = {
  id: string; conversationId: string; messageId: string; hostId: string; guestId: string;
  status: 'invited' | 'active' | 'finished' | 'declined' | 'cancelled';
  round: Round; version: number; createdAt: string; updatedAt: string;
};
export type GameAction = { action: 'accept' | 'decline' | 'cancel' | 'move'; expectedVersion: number; index?: number };
export const gameName = (kind: GameKind) => kind === 'connect-four' ? 'Connect Four' : 'Tic-Tac-Toe';
export function newRound(type: GameKind): Round {
  return { type, board: Array(type === 'connect-four' ? 42 : 9).fill(null), turn: 'X', winner: null, winning: [] };
}
export function validRound(value: unknown): value is Round {
  const r = value as Round | undefined;
  return !!r && ['tic-tac-toe', 'connect-four'].includes(r.type) && Array.isArray(r.board)
    && r.board.length === (r.type === 'connect-four' ? 42 : 9) && r.board.every(x => x === null || x === 'X' || x === 'O')
    && ['X', 'O'].includes(r.turn) && [null, 'X', 'O', 'draw'].includes(r.winner)
    && Array.isArray(r.winning) && r.winning.every(i => Number.isInteger(i) && i >= 0 && i < r.board.length);
}
export function move(round: Round, input: number): Round {
  if (!validRound(round)) throw Error('This saved round is invalid. Start a new game.');
  if (round.winner) throw Error('This round has finished. Start a rematch.');
  const four = round.type === 'connect-four', width = four ? 7 : 3, height = four ? 6 : 3;
  if (!Number.isInteger(input)) throw Error('Choose a valid move.');
  let cell = input;
  if (four) {
    if (input < 0 || input >= width) throw Error('Choose a column.');
    cell = -1;
    for (let y = height - 1; y >= 0; y--) if (round.board[y * width + input] === null) { cell = y * width + input; break; }
  }
  if (cell < 0 || cell >= round.board.length || round.board[cell] !== null) throw Error('Choose an empty space.');
  const board = [...round.board]; board[cell] = round.turn;
  const needed = four ? 4 : 3;
  let winning: number[] = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const cells = Array.from({ length: needed }, (_, i) => ({ x: x + dx! * i, y: y + dy! * i }));
    if (cells.every(p => p.x >= 0 && p.x < width && p.y >= 0 && p.y < height && board[p.y * width + p.x] === round.turn)) winning = cells.map(p => p.y * width + p.x);
  }
  return { ...round, board, turn: round.turn === 'X' ? 'O' : 'X', winner: winning.length ? round.turn : board.every(x => x !== null) ? 'draw' : null, winning };
}
export function changeGame(game: GameSession, actor: string, input: GameAction, at = new Date().toISOString()): GameSession {
  if (actor !== game.hostId && actor !== game.guestId) throw Error('Only the two invited players can play.');
  if (input.expectedVersion !== game.version) throw Error('This game changed on another device. Refresh and try again.');
  const next = { ...game, updatedAt: at, version: game.version + 1 };
  if (input.action === 'accept' || input.action === 'decline') {
    if (actor !== game.guestId || game.status !== 'invited') throw Error('Only the invited player can respond to this invitation.');
    next.status = input.action === 'accept' ? 'active' : 'declined'; return next;
  }
  if (input.action === 'cancel') {
    if (actor !== game.hostId || game.status !== 'invited') throw Error('Only the host can cancel a pending invitation.');
    next.status = 'cancelled'; return next;
  }
  if (game.status !== 'active') throw Error('Accept the invitation before playing.');
  if ((game.round.turn === 'X' ? game.hostId : game.guestId) !== actor) throw Error('Wait for the other player’s turn.');
  if (input.index === undefined) throw Error('Choose a move.');
  next.round = move(game.round, input.index);
  next.status = next.round.winner ? 'finished' : 'active';
  return next;
}

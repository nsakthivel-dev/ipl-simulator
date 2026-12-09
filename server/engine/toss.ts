import crypto from 'crypto';

export type CoinSide = 'Heads' | 'Tails';

/**
 * Generates an unbiased, cryptographically random coin toss result
 * completely independent of any user call or match seed.
 */
export function generateRandomCoinResult(): CoinSide {
  return crypto.randomInt(0, 2) === 0 ? 'Heads' : 'Tails';
}

/**
 * Resolves a cricket coin toss by generating an independent random coin result
 * and comparing it against the caller's chosen call.
 */
export function resolveFairCoinToss(params: {
  userCall: CoinSide;
  callerFranchiseId: string;
  opponentFranchiseId: string;
  coinFlip?: () => CoinSide;
}): {
  userCall: CoinSide;
  coinResult: CoinSide;
  callerWon: boolean;
  winnerFranchiseId: string;
} {
  const coinResult = (params.coinFlip || generateRandomCoinResult)();
  const callerWon = params.userCall === coinResult;
  const winnerFranchiseId = callerWon ? params.callerFranchiseId : params.opponentFranchiseId;

  return {
    userCall: params.userCall,
    coinResult,
    callerWon,
    winnerFranchiseId,
  };
}

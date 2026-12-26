export type IncomingOfferDecision = 'show' | 'ignore' | 'decline';

export interface IncomingOfferContext {
  inGroupCall: boolean;
  callUiActive: boolean;
  currentCallerId: string | null;
  acceptedCallerId: string | null;
}

export function decideIncomingOffer(ctx: IncomingOfferContext, from: string): IncomingOfferDecision {
  if (ctx.inGroupCall) return 'ignore';
  if (ctx.callUiActive) {
    if (ctx.currentCallerId === from) return 'ignore';
    return 'decline';
  }
  if (ctx.acceptedCallerId && ctx.acceptedCallerId !== from) return 'ignore';
  return 'show';
}
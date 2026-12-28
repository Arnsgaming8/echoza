export type IncomingOfferDecision = 'show' | 'ignore' | 'decline';

export interface IncomingOfferContext {
  inGroupCall: boolean;
  callUiActive: boolean;
  currentCallerId: string | null;
  acceptedCallerId: string | null;
}

export function decideIncomingOffer(ctx: IncomingOfferContext, from: string): IncomingOfferDecision {
  if (ctx.inGroupCall) return 'ignore';
  // This client already accepted a call from this peer. A repeated offer (for
  // example after the caller's socket reconnects) must not start a second ring.
  if (ctx.acceptedCallerId === from) return 'ignore';
  if (ctx.callUiActive) {
    if (ctx.currentCallerId === from) return 'ignore';
    return 'decline';
  }
  if (ctx.acceptedCallerId && ctx.acceptedCallerId !== from) return 'ignore';
  return 'show';
}
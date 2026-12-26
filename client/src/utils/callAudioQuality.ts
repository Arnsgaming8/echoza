// Tuning helpers that keep call audio clear and stable on weak or lossy networks.

const OPUS_PARAMS: Record<string, string> = {
  useinbandfec: '1',
  usedtx: '1',
  stereo: '0',
  minptime: '10',
  ptime: '20',
};

// Adds Opus in-band FEC and DTX to the SDP so lost audio packets can be
// rebuilt at the receiver and silence uses almost no bandwidth.
export function tuneOpusSdp(sdp: string): string {
  if (!sdp) return sdp;
  const eol = sdp.includes('\r\n') ? '\r\n' : '\n';
  const lines = sdp.split(/\r\n|\n/);
  const opusPts = new Set<string>();
  for (const line of lines) {
    const m = /^a=rtpmap:(\d+)\s+opus\//i.exec(line);
    if (m) opusPts.add(m[1]);
  }
  if (opusPts.size === 0) return sdp;

  const hasFmtp = new Set<string>();
  for (const line of lines) {
    const m = /^a=fmtp:(\d+)\s+/i.exec(line);
    if (m && opusPts.has(m[1])) hasFmtp.add(m[1]);
  }

  const out: string[] = [];
  for (const line of lines) {
    const fm = /^a=fmtp:(\d+)\s+(.*)$/i.exec(line);
    if (fm && opusPts.has(fm[1])) {
      const params = new Map<string, string>();
      for (const part of fm[2].split(';')) {
        const eq = part.indexOf('=');
        if (eq > 0) params.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
      }
      for (const [k, v] of Object.entries(OPUS_PARAMS)) params.set(k, v);
      const fmtp = [...params.entries()].map(([k, v]) => `${k}=${v}`).join(';');
      out.push(`a=fmtp:${fm[1]} ${fmtp}`);
      continue;
    }
    out.push(line);
    const rm = /^a=rtpmap:(\d+)\s+opus\//i.exec(line);
    if (rm && !hasFmtp.has(rm[1])) {
      const fmtp = Object.entries(OPUS_PARAMS).map(([k, v]) => `${k}=${v}`).join(';');
      out.push(`a=fmtp:${rm[1]} ${fmtp}`);
    }
  }
  return out.join(eol);
}

// Gives audio high packet priority and a steady bitrate, and keeps video from
// starving audio when bandwidth drops.
export function tuneSenderForBadNetwork(sender: RTCRtpSender): void {
  const kind = sender.track?.kind;
  if (!kind) return;
  try {
    const p = sender.getParameters();
    if (!p.encodings || p.encodings.length === 0) p.encodings = [{}];
    if (kind === 'audio') {
      p.encodings.forEach(enc => {
        enc.maxBitrate = 48_000;
        (enc as any).networkPriority = 'high';
        (enc as any).priority = 'high';
      });
    } else if (kind === 'video') {
      p.encodings.forEach(enc => {
        enc.maxBitrate = 600_000;
        (enc as any).networkPriority = 'low';
        (enc as any).priority = 'low';
      });
      p.degradationPreference = 'balanced';
    }
    sender.setParameters(p).catch(() => {});
  } catch {}
}

// Smooths incoming audio over jittery links with a small extra buffer.
export function tuneReceiverForBadNetwork(receiver: RTCRtpReceiver): void {
  try {
    if (receiver.track?.kind === 'audio') {
      (receiver as any).jitterBufferTarget = 120;
    }
  } catch {}
}

export function tunePeerForBadNetwork(pc: RTCPeerConnection): void {
  try {
    pc.getSenders().forEach(tuneSenderForBadNetwork);
    pc.getReceivers().forEach(tuneReceiverForBadNetwork);
  } catch {}
}

// Drops the extra audio buffer after the app returns from the background so
// sound catches up and does not stay delayed.
export function nudgeReceiversLowLatency(pc: RTCPeerConnection): void {
  try {
    pc.getReceivers().forEach(receiver => {
      if (receiver.track?.kind !== 'audio') return;
      try { (receiver as any).jitterBufferTarget = 0; } catch {}
      try { (receiver as any).playoutDelayHint = 0; } catch {}
    });
  } catch {}
}

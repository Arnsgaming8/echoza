import { useEffect, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';

const ticker = keyframes`
  0% { transform: translateX(0); }
  100% { transform: translateX(-50%); }
`;

const Wrapper = styled.span`
  display: block;
  width: 100%;
  position: relative;
  overflow: hidden;
  white-space: nowrap;
`;

const Measure = styled.span`
  position: absolute;
  visibility: hidden;
  white-space: nowrap;
  pointer-events: none;
`;

const TickerInner = styled.span<{ $speed: number }>`
  display: inline-flex;
  white-space: nowrap;
  animation: ${ticker} ${({ $speed }) => $speed}s linear infinite;
`;

interface MarqueeTextProps {
  text: string | undefined;
}

export default function MarqueeText({ text }: MarqueeTextProps) {
  const containerRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    const measure = measureRef.current;
    if (!container || !measure) return;

    const update = () => setOverflows(measure.scrollWidth > container.clientWidth);
    update();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(update);
      ro.observe(container);
    }
    window.addEventListener('resize', update);

    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [text]);

  if (!text) return <>&nbsp;</>;

  const speed = Math.max(8, text.length * 0.4);

  return (
    <Wrapper ref={containerRef}>
      <Measure ref={measureRef}>{text}</Measure>
      {overflows ? (
        <TickerInner $speed={speed}>
          <span style={{ paddingRight: 24 }}>{text}</span>
          <span style={{ paddingRight: 24 }}>{text}</span>
        </TickerInner>
      ) : (
        text
      )}
    </Wrapper>
  );
}

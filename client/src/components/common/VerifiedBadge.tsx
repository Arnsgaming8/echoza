import styled from 'styled-components';

const ARNAV_SEAL_BODY = 'm344-60-76-128-144-32 14-148-98-112 98-112-14-148 144-32 76-128 136 58 136-58 76 128 144 32-14 148 98 112-98 112 14 148-144 32-76 128-136-58-136 58Zm34-102 102-44 104 44 56-96 110-26-10-112 74-84-74-86 10-112-110-24-58-96-102 44-104-44-56 96-110 24 10 112-74 86 74 84-10 114 110 24 58 96Z';
const ARNAV_CHECK = 'M438-338 664-564 608-622 438-452 352-536 296-480Z';
const ADI_BADGE_PATH = 'M480-80 120-280v-400l360-200 360 200v400L480-80ZM364-590q23-24 53-37t63-13q33 0 63 13t53 37l120-67-236-131-236 131 120 67Zm76 396v-131q-54-14-87-57t-33-98q0-11 1-20.5t4-19.5l-125-70v263l240 133Zm96.5-229.5Q560-447 560-480t-23.5-56.5Q513-560 480-560t-56.5 23.5Q400-513 400-480t23.5 56.5Q447-400 480-400t56.5-23.5ZM520-194l240-133v-263l-125 70q3 10 4 19.5t1 20.5q0 55-33 98t-87 57v131Z';

const BADGES: Record<string, { solidPath: string }> = {
  'Arnav_Echoza': { solidPath: ARNAV_SEAL_BODY },
  'Adi': { solidPath: ADI_BADGE_PATH },
};

const INK = '#B3341C';

const Badge = styled.svg`
  display: inline-block;
  width: 1.3em;
  height: 1.3em;
  vertical-align: -0.22em;
  margin-left: 4px;
  flex-shrink: 0;
  overflow: visible;
`;

interface VerifiedBadgeProps {
  username?: string;
  title?: string;
}

export default function VerifiedBadge({ username, title }: VerifiedBadgeProps) {
  const badge = username ? BADGES[username] : undefined;
  if (!badge) return null;
  return (
    <Badge
      viewBox="0 -960 960 960"
      role="img"
      aria-label={title || 'Verified'}
    >
      <title>{title || 'Verified'}</title>
      {username === 'Arnav_Echoza' ? (
        <>
          <path
            d={ARNAV_SEAL_BODY}
            fill={INK}
            fillOpacity={0.12}
            stroke={INK}
            strokeWidth={56}
            strokeLinejoin="round"
          />
          <path d={ARNAV_CHECK} fill={INK} />
        </>
      ) : (
        <path d={badge.solidPath} fill={INK} />
      )}
    </Badge>
  );
}

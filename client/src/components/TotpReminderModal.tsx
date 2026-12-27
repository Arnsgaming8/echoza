import { useEffect, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import { FiShield } from 'react-icons/fi';
import { Button } from './common';
import { apiUrl } from '../utils/api';

interface TotpReminderModalProps {
  userId?: string | null;
  onSetUp: () => void;
}

const fadeIn = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;

const riseIn = keyframes`
  from { opacity: 0; transform: translateY(12px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
`;

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 998;
  padding: 20px;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  animation: ${fadeIn} 0.2s ease;
`;

const Card = styled.div`
  width: 100%;
  max-width: 380px;
  background: ${({ theme }) => theme.colors.bg.card};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.lg};
  box-shadow: ${({ theme }) => theme.shadow.lg};
  padding: 26px 22px 20px;
  text-align: center;
  animation: ${riseIn} 0.25s ease;
`;

const IconRing = styled.div`
  width: 58px;
  height: 58px;
  margin: 0 auto 14px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) => theme.colors.primary.echoBlue}1A;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  font-size: 26px;
`;

const Title = styled.h2`
  font-family: ${({ theme }) => theme.font.display};
  font-size: ${({ theme }) => theme.font.size.xl};
  font-weight: ${({ theme }) => theme.font.weight.regular};
  color: ${({ theme }) => theme.colors.text.primary};
  margin: 0 0 8px;
`;

const Text = styled.p`
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.55;
  margin: 0 0 20px;
`;

const BtnRow = styled.div`
  display: flex;
  gap: 10px;

  > * {
    flex: 1;
  }
`;

export default function TotpReminderModal({ userId, onSetUp }: TotpReminderModalProps) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) {
      setVisible(false);
      return;
    }
    try {
      if (localStorage.getItem(`echoza-totpReminderDismissed:${userId}`) === '1') {
        return;
      }
    } catch {}
    let cancelled = false;
    fetch(apiUrl('/api/auth/totp/status'), { credentials: 'same-origin' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (cancelled || !d) return;
        if (!d.enabled && !d.reminderDismissed) setVisible(true);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [userId]);

  if (!visible) return null;

  const handleNotNow = () => {
    setVisible(false);
    if (userId) {
      try { localStorage.setItem(`echoza-totpReminderDismissed:${userId}`, '1'); } catch {}
    }
    setBusy(true);
    fetch(apiUrl('/api/auth/totp/reminder-dismiss'), {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => {}).finally(() => setBusy(false));
  };

  const handleSetUp = () => {
    setVisible(false);
    onSetUp();
  };

  return (
    <Overlay role="dialog" aria-modal="true" aria-labelledby="totp-reminder-title">
      <Card>
        <IconRing><FiShield /></IconRing>
        <Title id="totp-reminder-title">Protect your account</Title>
        <Text>
          Set up an authenticator app so you can reset your password with a 6-digit code. Use it if you cannot get an email code.
        </Text>
        <BtnRow>
          <Button variant="secondary" onClick={handleNotNow} disabled={busy}>
            Not now
          </Button>
          <Button onClick={handleSetUp}>
            Set up now
          </Button>
        </BtnRow>
      </Card>
    </Overlay>
  );
}

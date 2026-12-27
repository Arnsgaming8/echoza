import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import styled from 'styled-components';
import QRCode from 'qrcode';
import { FiShield } from 'react-icons/fi';
import { Button, Input } from '../components/common';
import { useAuth } from '../contexts/AuthContext';
import { apiUrl } from '../utils/api';

type Step = 'prompt' | 'setup' | 'codes';

const Wrapper = styled.div`
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing.xl};
  background: transparent;
`;

const Card = styled.div`
  width: 100%;
  max-width: 420px;
  padding: ${({ theme }) => theme.spacing.xl};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.colors.bg.card};
  box-shadow: ${({ theme }) => theme.shadow.md};
  animation: fadeIn 0.4s ease;
  border: 1.5px solid ${({ theme }) => theme.colors.border};

  @media (max-width: 480px) {
    padding: ${({ theme }) => theme.spacing.lg} ${({ theme }) => theme.spacing.md};
  }
`;

const LogoLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: ${({ theme }) => theme.font.display};
  font-size: 25px;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: 0.6px;
  margin-bottom: 16px;
`;

const LogoImg = styled.img`
  width: 26px;
  height: 26px;
  display: block;
`;

const ShieldBadge = styled.div`
  width: 54px;
  height: 54px;
  margin: 4px auto 14px;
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
  font-size: 32px;
  font-weight: 400;
  margin-bottom: ${({ theme }) => theme.spacing.sm};
  letter-spacing: 0.5px;
  color: ${({ theme }) => theme.colors.text.primary};

  @media (max-width: 480px) {
    font-size: ${({ theme }) => theme.font.size.xl};
  }
`;

const PromptText = styled.p`
  font-size: ${({ theme }) => theme.font.size.md};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
  line-height: 1.55;
  margin-bottom: ${({ theme }) => theme.spacing.md};
`;

const Subtitle = styled.p`
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing.lg};
  line-height: 1.5;
  font-size: ${({ theme }) => theme.font.size.sm};
`;

const Actions = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.sm};
  margin-top: ${({ theme }) => theme.spacing.lg};
`;

const ButtonRow = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing.sm};
`;

const ErrorMsg = styled.div`
  background: ${({ theme }) => theme.colors.danger}15;
  color: ${({ theme }) => theme.colors.danger};
  padding: 10px 14px;
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: ${({ theme }) => theme.font.size.sm};
  text-align: center;
  margin-bottom: ${({ theme }) => theme.spacing.md};
  line-height: 1.4;
`;

const SuccessMsg = styled.div`
  background: rgba(34, 197, 94, 0.1);
  color: #22C55E;
  padding: 10px 14px;
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: ${({ theme }) => theme.font.size.sm};
  margin-bottom: ${({ theme }) => theme.spacing.md};
  line-height: 1.5;
`;

const QrBox = styled.div`
  display: flex;
  justify-content: center;
  padding: 12px;
  background: #FFFFFF;
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  box-shadow: ${({ theme }) => theme.shadow.sm};
  margin-bottom: 12px;
`;

const QrImg = styled.img`
  width: 190px;
  height: 190px;
  display: block;
`;

const SecretBox = styled.div`
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 14px;
  letter-spacing: 1px;
  word-break: break-all;
  user-select: all;
  padding: 10px 12px;
  margin-bottom: 12px;
  background: ${({ theme }) => theme.colors.bg.input};
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  color: ${({ theme }) => theme.colors.text.primary};
`;

const CodesGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 16px;
`;

const BackupCode = styled.div`
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 15px;
  letter-spacing: 0.5px;
  text-align: center;
  padding: 9px 8px;
  background: ${({ theme }) => theme.colors.bg.input};
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  color: ${({ theme }) => theme.colors.text.primary};
  user-select: all;
`;

export default function SignupAuthenticator() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('prompt');
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch(apiUrl('/api/auth/totp/status'), { credentials: 'same-origin' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (cancelled || !d) return;
        if (d.enabled) navigate('/dashboard', { replace: true });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [navigate]);

  const finish = () => {
    if ((window.navigator as any).standalone) {
      window.location.href = '/dashboard';
    } else {
      navigate('/dashboard', { replace: true });
    }
  };

  const handleNotNow = () => {
    if (user?.id) {
      try { localStorage.setItem(`echoza-totpReminderDismissed:${user.id}`, '1'); } catch {}
    }
    try {
      fetch(apiUrl('/api/auth/totp/reminder-dismiss'), {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true,
      }).catch(() => {});
    } catch {}
    finish();
  };

  const startSetup = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await fetch(apiUrl('/api/auth/totp/setup'), {
        method: 'POST',
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.otpauthUrl || !data?.secret) {
        setError(data?.error || 'Could not start authenticator setup.');
        return;
      }
      const qr = await QRCode.toDataURL(data.otpauthUrl, {
        width: 220,
        margin: 1,
        color: { dark: '#17130E', light: '#FFFFFF' },
      });
      setCode('');
      setSetup({ secret: data.secret, qr });
      setStep('setup');
    } catch {
      setError('Connection error. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const confirmSetup = async () => {
    if (!setup || busy) return;
    setError('');
    const clean = code.replace(/\D/g, '');
    if (clean.length !== 6) {
      setError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(apiUrl('/api/auth/totp/enable'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(data?.backupCodes)) {
        setError(data?.error || 'Could not turn on authenticator recovery.');
        return;
      }
      setBackupCodes(data.backupCodes);
      setSetup(null);
      setCode('');
      setStep('codes');
    } catch {
      setError('Connection error. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Wrapper>
      <Card>
        <LogoLink to="/">
          <LogoImg src="/echoza-logo.svg" alt="" />
          Echoza
        </LogoLink>

        {step === 'prompt' && (
          <>
            <ShieldBadge><FiShield /></ShieldBadge>
            <Title>Secure your account</Title>
            <PromptText>
              Didn&apos;t put your email or don&apos;t have one? Set up an authenticator app so you can reset your password and login securely.
            </PromptText>
            <Subtitle>
              Use Google Authenticator or another authenticator app. You can use it to reset your password with a 6-digit code or one of your backup codes.
            </Subtitle>
            {error && <ErrorMsg>{error}</ErrorMsg>}
            <Actions>
              <Button onClick={startSetup} disabled={busy} fullWidth>
                <FiShield /> {busy ? 'Loading...' : 'Set up authenticator'}
              </Button>
              <Button variant="secondary" onClick={handleNotNow} disabled={busy} fullWidth>
                Not now
              </Button>
            </Actions>
          </>
        )}

        {step === 'setup' && setup && (
          <>
            <Title>Set up your authenticator</Title>
            <Subtitle>
              Scan this QR code in Google Authenticator. Or add this key by hand:
            </Subtitle>
            {error && <ErrorMsg>{error}</ErrorMsg>}
            <QrBox>
              <QrImg src={setup.qr} alt="Authenticator QR code" />
            </QrBox>
            <SecretBox>{setup.secret}</SecretBox>
            <Input
              label="6-digit code from the app"
              placeholder="000000"
              value={code}
              onChange={v => setCode(v.replace(/\D/g, '').slice(0, 6))}
              disabled={busy}
              autoFocus
            />
            <Actions>
              <ButtonRow>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setStep('prompt');
                    setSetup(null);
                    setCode('');
                    setError('');
                  }}
                  disabled={busy}
                  fullWidth
                >
                  Back
                </Button>
                <Button onClick={confirmSetup} disabled={busy || code.length !== 6} fullWidth>
                  {busy ? 'Checking...' : 'Turn on'}
                </Button>
              </ButtonRow>
            </Actions>
          </>
        )}

        {step === 'codes' && backupCodes && (
          <>
            <Title>Save your backup codes</Title>
            <SuccessMsg>
              Authenticator recovery is on. Save these backup codes. Each code works once. They will not be shown again.
            </SuccessMsg>
            <CodesGrid>
              {backupCodes.map(c => (
                <BackupCode key={c}>{c}</BackupCode>
              ))}
            </CodesGrid>
            <Button onClick={finish} fullWidth>
              I saved my backup codes
            </Button>
          </>
        )}
      </Card>
    </Wrapper>
  );
}

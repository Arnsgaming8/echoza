import { useState, useEffect, useRef, useCallback } from 'react';
import styled, { keyframes } from 'styled-components';
import QRCode from 'qrcode';
import { Avatar, Button, Input, PasswordInput, VerifiedBadge } from '../common';
import { FiX, FiAlertTriangle, FiTrash2, FiBell, FiBellOff, FiSmartphone, FiLogOut, FiSun, FiMoon, FiCamera, FiCheck, FiShield } from 'react-icons/fi';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { apiUrl } from '../../utils/api';
import { isIOS, isIOSStandalone } from '../../utils/iosCapability';
import { getEmailError as emailFormatError } from '../../utils/validateEmail';
import PairingHost from '../pair/PairingHost';

interface SettingsModalProps {
  socket: any;
  onClose: () => void;
  focusAuthenticator?: boolean;
}

const shake = keyframes`
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-4px); }
  75% { transform: translateX(4px); }
`;

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
  animation: fadeIn 0.2s ease;
`;

const Modal = styled.div`
  width: 420px;
  max-width: 92vw;
  max-height: 90vh;
  overflow-y: auto;
  background: ${({ theme }) => theme.colors.bg.card};
  border-radius: ${({ theme }) => theme.radius.lg};
  box-shadow: ${({ theme }) => theme.shadow.lg};
  animation: fadeIn 0.3s ease;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing.lg};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border};
`;

const Title = styled.h3`
  font-size: ${({ theme }) => theme.font.size.lg};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
`;

const CloseBtn = styled.button`
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 18px;

  &:hover {
    background: ${({ theme }) => theme.colors.bg.hover};
  }
`;

const Body = styled.div`
  padding: ${({ theme }) => theme.spacing.lg};
`;

const Section = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing.xl};
`;

const SectionTitle = styled.h4`
  font-size: ${({ theme }) => theme.font.size.md};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing.sm};
`;

const SectionDesc = styled.p`
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing.md};
  line-height: 1.5;
`;

const DangerBox = styled.div`
  background: rgba(255, 59, 92, 0.08);
  border: 1px solid rgba(255, 59, 92, 0.25);
  border-radius: ${({ theme }) => theme.radius.md};
  padding: ${({ theme }) => theme.spacing.md};
`;

const AppearanceRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  padding: ${({ theme }) => theme.spacing.md};
  margin-bottom: ${({ theme }) => theme.spacing.xl};
`;

const RowLabel = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: ${({ theme }) => theme.font.size.md};
  font-weight: ${({ theme }) => theme.font.weight.medium};
  color: ${({ theme }) => theme.colors.text.primary};
`;

const Switch = styled.button<{ $on: boolean }>`
  position: relative;
  width: 46px;
  height: 24px;
  flex-shrink: 0;
  border: none;
  border-radius: 999px;
  background: ${({ $on, theme }) => ($on ? theme.colors.primary.echoBlue : theme.colors.border)};
  cursor: pointer;
  transition: background 0.2s ease;

  &::after {
    content: '';
    position: absolute;
    top: 2px;
    left: ${({ $on }) => ($on ? '22px' : '2px')};
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: white;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
    transition: left 0.2s ease;
  }
`;

const DangerHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  color: ${({ theme }) => theme.colors.danger || '#FF3B5C'};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  font-size: ${({ theme }) => theme.font.size.sm};
  margin-bottom: ${({ theme }) => theme.spacing.sm};
`;

const ConfirmCheckbox = styled.label`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  padding: 4px 0;

  input {
    width: 16px;
    height: 16px;
    accent-color: ${({ theme }) => theme.colors.danger || '#FF3B5C'};
    cursor: pointer;
  }
`;

const ErrorMsg = styled.div`
  background: rgba(255, 59, 92, 0.1);
  color: ${({ theme }) => theme.colors.danger || '#FF3B5C'};
  padding: 10px 14px;
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: ${({ theme }) => theme.font.size.sm};
  text-align: center;
  animation: ${shake} 0.3s ease;
`;

const SuccessMsg = styled.div`
  background: rgba(58, 123, 255, 0.1);
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  padding: 10px 14px;
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: ${({ theme }) => theme.font.size.sm};
  text-align: center;
  white-space: pre-line;
  margin-bottom: ${({ theme }) => theme.spacing.md};
`;

const Footer = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.spacing.sm};
  padding: ${({ theme }) => theme.spacing.lg};
  border-top: 1px solid ${({ theme }) => theme.colors.border};
`;

const ProfileRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.md};
  margin-bottom: ${({ theme }) => theme.spacing.lg};
  padding-bottom: ${({ theme }) => theme.spacing.lg};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border};
`;

const ProfileInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const ProfileName = styled.div`
  font-size: ${({ theme }) => theme.font.size.md};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
`;

const ProfileLabel = styled.div`
  font-size: ${({ theme }) => theme.font.size.xs};
  color: ${({ theme }) => theme.colors.text.secondary};
`;

const WideActionBtn = styled.button<{ $white?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 9px 18px;
  margin-bottom: ${({ theme }) => theme.spacing.sm};
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  background: ${({ $white, theme }) => ($white ? '#FFFFFF' : theme.colors.danger)};
  color: ${({ $white, theme }) => ($white ? '#17130E' : theme.colors.primary.softWhite)};
  font-family: inherit;
  font-size: ${({ theme }) => theme.font.size.md};
  font-weight: ${({ theme }) => theme.font.weight.medium};
  letter-spacing: 0.2px;
  box-shadow: ${({ theme }) => theme.shadow.sm};
  cursor: pointer;
  white-space: nowrap;
  transition: transform ${({ theme }) => theme.transition},
              box-shadow ${({ theme }) => theme.transition};

  &:hover {
    transform: translate(-1px, -1px);
    box-shadow: ${({ theme }) => theme.shadow.md};
  }

  &:active {
    transform: translate(2px, 2px);
    box-shadow: none;
  }
`;

const TotpQrBox = styled.div`
  display: flex;
  justify-content: center;
  padding: 12px;
  background: #FFFFFF;
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  box-shadow: ${({ theme }) => theme.shadow.sm};
  margin-bottom: 12px;
`;

const TotpQrImg = styled.img`
  width: 190px;
  height: 190px;
  display: block;
`;

const TotpHelp = styled.p`
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-bottom: 8px;
  line-height: 1.5;
`;

const TotpSecretBox = styled.div`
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

const TotpCodesGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 12px;
`;

const TotpBackupCode = styled.div`
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 15px;
  letter-spacing: 1px;
  text-align: center;
  padding: 8px 6px;
  background: ${({ theme }) => theme.colors.bg.input};
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  color: ${({ theme }) => theme.colors.text.primary};
`;

const TotpStatusRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  background: ${({ theme }) => theme.colors.bg.hover};
  border-radius: ${({ theme }) => theme.radius.md};
`;

const TotpStatusText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ theme }) => theme.colors.text.primary};

  span {
    font-size: ${({ theme }) => theme.font.size.xs};
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`;

const TotpLoginRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  margin-top: 12px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
`;

const NotifRow = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  background: ${({ theme }) => theme.colors.bg.hover};
  border-radius: ${({ theme }) => theme.radius.md};
  margin-bottom: 8px;
`;

const NotifIconBox = styled.div<{ $on?: boolean }>`
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: ${({ $on, theme }) =>
    $on ? theme.colors.primary.echoBlue : theme.colors.bg.card};
  color: ${({ $on }) => ($on ? 'white' : 'inherit')};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
`;

const NotifText = styled.div`
  flex: 1;
  min-width: 0;
`;

const NotifTitle = styled.div`
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
`;

const NotifDesc = styled.div`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-top: 2px;
  line-height: 1.4;
`;

const InstallHint = styled.div`
  background: rgba(245, 158, 11, 0.08);
  border: 1px solid rgba(245, 158, 11, 0.3);
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  padding: 10px 12px;
  border-radius: ${({ theme }) => theme.radius.md};
  margin-bottom: 8px;
  line-height: 1.4;
`;

const ChangePhotoBtn = styled.button`
  margin-top: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: ${({ theme }) => theme.radius.pill};
  border: 1px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme }) => theme.colors.bg.input};
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: ${({ theme }) => theme.font.nunito};
  font-size: ${({ theme }) => theme.font.size.xs};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  cursor: pointer;
  transition: background 0.15s ease;

  &:hover {
    background: ${({ theme }) => theme.colors.bg.hover};
  }
`;

const HiddenInput = styled.input`
  display: none;
`;

const ProfileForm = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.md};
`;

const CROP_SIZE = 280;

const CropOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1001;
  background: rgba(0, 0, 0, 0.85);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  animation: fadeIn 0.2s ease;
`;

const CropContainer = styled.div`
  width: ${CROP_SIZE}px;
  height: ${CROP_SIZE}px;
  position: relative;
  border-radius: 50%;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
  box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.55);

  &:active {
    cursor: grabbing;
  }
`;

const CropImage = styled.img<{ $x: number; $y: number; $dw: number; $dh: number }>`
  position: absolute;
  left: ${({ $x }) => $x}px;
  top: ${({ $y }) => $y}px;
  width: ${({ $dw }) => $dw}px;
  height: ${({ $dh }) => $dh}px;
  max-width: none;
  max-height: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
`;

const GridOverlay = styled.div`
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;

  &::before, &::after {
    content: '';
    position: absolute;
    background: rgba(255, 255, 255, 0.3);
  }

  &::before {
    left: 50%;
    top: 0;
    bottom: 0;
    width: 1px;
    transform: translateX(-0.5px);
  }

  &::after {
    top: 50%;
    left: 0;
    right: 0;
    height: 1px;
    transform: translateY(-0.5px);
  }
`;

const CropRing = styled.div`
  position: absolute;
  inset: -1px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.7);
  pointer-events: none;
`;

const CropControls = styled.div`
  position: relative;
  z-index: 1;
  display: flex;
  gap: 20px;
  margin-top: 24px;
`;

const ZoomSlider = styled.input`
  width: ${CROP_SIZE}px;
  max-width: 90vw;
  margin-top: 18px;
  -webkit-appearance: none;
  appearance: none;
  height: 4px;
  border-radius: 2px;
  position: relative;
  z-index: 1;
  background: rgba(255, 255, 255, 0.3);
  outline: none;

  &::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: white;
    cursor: pointer;
    box-shadow: 0 1px 4px rgba(0,0,0,0.3);
  }

  &::-moz-range-thumb {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: white;
    cursor: pointer;
    border: none;
    box-shadow: 0 1px 4px rgba(0,0,0,0.3);
  }
`;

const PreviewLabel = styled.p`
  position: relative;
  z-index: 1;
  color: rgba(255, 255, 255, 0.6);
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 1px;
  margin-top: 20px;
  margin-bottom: 8px;
  text-align: center;
`;

const PreviewCanvas = styled.canvas`
  position: relative;
  z-index: 1;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.25);
  flex-shrink: 0;
`;

const CropTitle = styled.p`
  position: relative;
  z-index: 1;
  color: white;
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 20px;
  text-align: center;
`;

const LOCKED_USERNAMES = ['Arnav_Echoza', 'Adi'];

export default function SettingsModal({ socket, onClose, focusAuthenticator }: SettingsModalProps) {
  const { user, logout, updateUser } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [step, setStep] = useState<'initial' | 'confirm'>('initial');
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);

  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission;
  });
  const [subscribed, setSubscribed] = useState(false);
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifMsg, setNotifMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [showPairing, setShowPairing] = useState(false);
  const [totpStatus, setTotpStatus] = useState<{ enabled: boolean; backupCodesRemaining: number; requireLogin: boolean } | null>(null);
  const [totpSetup, setTotpSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpError, setTotpError] = useState('');
  const [totpNotice, setTotpNotice] = useState('');
  const [totpBackupCodes, setTotpBackupCodes] = useState<string[] | null>(null);
  const authSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focusAuthenticator) return;
    const timer = setTimeout(() => {
      authSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 200);
    return () => clearTimeout(timer);
  }, [focusAuthenticator]);

  const [username, setUsername] = useState(user?.username || '');
  const [avatarDraft, setAvatarDraft] = useState(user?.avatar || '');
  const [email, setEmail] = useState(user?.email || '');
  const [usernameError, setUsernameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const profileResultHandlerRef = useRef<((result: any) => void) | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);
  const [cropScale, setCropScale] = useState(1);
  const [minCropScale, setMinCropScale] = useState(1);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; imgX: number; imgY: number }>({ startX: 0, startY: 0, imgX: 0, imgY: 0 });
  const cropImgRef = useRef<HTMLImageElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isLocked = LOCKED_USERNAMES.includes(user?.username || '');

  const refreshNotifState = async () => {
    if (typeof Notification === 'undefined') {
      setPermission('unsupported');
      setSubscribed(false);
      return;
    }
    setPermission(Notification.permission);
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        setSubscribed(!!sub);
      } catch {
        setSubscribed(false);
      }
    } else {
      setSubscribed(false);
    }
  };

  useEffect(() => { refreshNotifState(); }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(apiUrl('/api/users/me'), { credentials: 'same-origin' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (cancelled || !d) return;
        if (d.email !== undefined) setEmail(d.email || '');
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(apiUrl('/api/auth/totp/status'), { credentials: 'same-origin' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (cancelled || !d) return;
        setTotpStatus({
          enabled: !!d.enabled,
          backupCodesRemaining: Number(d.backupCodesRemaining) || 0,
          requireLogin: !!d.requireLogin,
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => () => {
    if (socket && profileResultHandlerRef.current) {
      socket.off('profile:updateResult', profileResultHandlerRef.current);
      profileResultHandlerRef.current = null;
    }
  }, [socket]);

  useEffect(() => {
    if (!cropSrc || !cropImgRef.current || !previewCanvasRef.current) return;

    const img = cropImgRef.current;
    const viewSize = CROP_SIZE;
    const imgW = img.naturalWidth;
    const imgH = img.naturalHeight;
    const scale = cropScale;

    const offsetX = -cropX / scale;
    const offsetY = -cropY / scale;
    const cropSide = viewSize / scale;

    const clampedX = Math.max(0, Math.min(offsetX, imgW - cropSide));
    const clampedY = Math.max(0, Math.min(offsetY, imgH - cropSide));

    const previewSize = 72;
    const canvas = previewCanvasRef.current;
    canvas.width = previewSize;
    canvas.height = previewSize;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, previewSize, previewSize);
    ctx.drawImage(img, clampedX, clampedY, cropSide, cropSide, 0, 0, previewSize, previewSize);
  }, [cropSrc, cropX, cropY, cropScale]);



  const iOS = isIOS();
  const standalone = isIOSStandalone();

  const enableNotifications = async () => {
    setNotifMsg(null);
    setNotifBusy(true);
    try {
      if (iOS && !standalone) {
        setNotifMsg({ kind: 'err', text: 'Install Echoza to your home screen first (use Safari\u2019s Share menu \u2192 Add to Home Screen), then re-open the installed app.' });
        return;
      }
      if (typeof Notification === 'undefined') {
        setNotifMsg({ kind: 'err', text: 'Notifications are not supported in this browser.' });
        return;
      }
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm === 'granted') {
        window.dispatchEvent(new Event('echoza:enable-push'));
        await new Promise(resolve => setTimeout(resolve, 600));
        await refreshNotifState();
        setNotifMsg({ kind: 'ok', text: 'Notifications enabled. Use \u201cSend test push\u201d to confirm.' });
      } else if (perm === 'denied') {
        setNotifMsg({ kind: 'err', text: 'Permission was denied. To re-enable, open Safari Settings \u2192 Safari \u2192 Notifications for this website.' });
      } else {
        setNotifMsg({ kind: 'err', text: 'No response from the permission prompt.' });
      }
    } catch (err: any) {
      setNotifMsg({ kind: 'err', text: `Error: ${err?.message || String(err)}` });
    } finally {
      setNotifBusy(false);
    }
  };

  const sendTestPush = async () => {
    setNotifMsg(null);
    setNotifBusy(true);
    try {
      const r = await fetch(apiUrl('/api/push/test'), {
        method: 'POST',
        credentials: 'same-origin',
      });
      const data = await r.json();
      if (!r.ok) {
        setNotifMsg({ kind: 'err', text: data.error || `Server error ${r.status}` });
        return;
      }
      if (data.success === false && data.reason === 'no_subscriptions') {
        setNotifMsg({ kind: 'err', text: 'No push subscription yet. Tap \u201cEnable notifications\u201d first, then try again.' });
        return;
      }
      setNotifMsg({ kind: 'ok', text: 'Test push sent!' });
    } catch (err: any) {
      setNotifMsg({ kind: 'err', text: `Network error: ${err?.message || String(err)}` });
    } finally {
      setNotifBusy(false);
    }
  };

  const startTotpSetup = async () => {
    setTotpError('');
    setTotpNotice('');
    setTotpBackupCodes(null);
    setTotpBusy(true);
    try {
      const res = await fetch(apiUrl('/api/auth/totp/setup'), {
        method: 'POST',
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.otpauthUrl || !data?.secret) {
        setTotpError(data?.error || 'Could not start authenticator setup.');
        return;
      }
      const qr = await QRCode.toDataURL(data.otpauthUrl, {
        width: 220,
        margin: 1,
        color: { dark: '#17130E', light: '#FFFFFF' },
      });
      setTotpCode('');
      setTotpSetup({ secret: data.secret, qr });
    } catch {
      setTotpError('Connection error. Please try again.');
    } finally {
      setTotpBusy(false);
    }
  };

  const cancelTotpSetup = () => {
    setTotpSetup(null);
    setTotpCode('');
    setTotpError('');
  };

  const confirmTotpSetup = async () => {
    if (!totpSetup || totpBusy) return;
    setTotpError('');
    const clean = totpCode.replace(/\D/g, '');
    if (clean.length !== 6) {
      setTotpError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setTotpBusy(true);
    try {
      const res = await fetch(apiUrl('/api/auth/totp/enable'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(data?.backupCodes)) {
        setTotpError(data?.error || 'Could not turn on authenticator recovery.');
        return;
      }
      setTotpSetup(null);
      setTotpCode('');
      setTotpBackupCodes(data.backupCodes);
      setTotpStatus({ enabled: true, backupCodesRemaining: data.backupCodes.length, requireLogin: false });
    } catch {
      setTotpError('Connection error. Please try again.');
    } finally {
      setTotpBusy(false);
    }
  };

  const dismissBackupCodes = () => {
    setTotpBackupCodes(null);
    setTotpNotice('Authenticator recovery is on.');
  };

  const turnOffTotp = async () => {
    if (!window.confirm('Turn off authenticator recovery? Password resets will use email codes again.')) return;
    setTotpError('');
    setTotpNotice('');
    setTotpBusy(true);
    try {
      const res = await fetch(apiUrl('/api/auth/totp/disable'), {
        method: 'POST',
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setTotpError(data?.error || 'Could not turn off authenticator recovery.');
        return;
      }
      setTotpStatus({ enabled: false, backupCodesRemaining: 0, requireLogin: false });
      setTotpBackupCodes(null);
      setTotpSetup(null);
      setTotpCode('');
      setTotpNotice('Authenticator recovery is off.');
    } catch {
      setTotpError('Connection error. Please try again.');
    } finally {
      setTotpBusy(false);
    }
  };

  const toggleRequireLogin = async () => {
    if (!totpStatus?.enabled || totpBusy) return;
    const next = !totpStatus.requireLogin;
    setTotpError('');
    setTotpNotice('');
    setTotpBusy(true);
    try {
      const res = await fetch(apiUrl('/api/auth/totp/login-requirement'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ required: next }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setTotpError(data?.error || 'Could not update the login requirement.');
        return;
      }
      setTotpStatus(prev => (prev ? { ...prev, requireLogin: !!data?.requireLogin } : prev));
    } catch {
      setTotpError('Connection error. Please try again.');
    } finally {
      setTotpBusy(false);
    }
  };

  const permKind: 'on' | 'off' | 'blocked' =
    permission === 'granted' ? (subscribed ? 'on' : 'off')
    : permission === 'denied' ? 'blocked'
    : 'off';

  const finishCrop = useCallback(() => {
    if (!cropSrc || !cropImgRef.current) return;

    const img = cropImgRef.current;
    const viewSize = CROP_SIZE;
    const imgW = img.naturalWidth;
    const imgH = img.naturalHeight;
    const scale = cropScale;

    const offsetX = -cropX / scale;
    const offsetY = -cropY / scale;
    const cropSide = viewSize / scale;

    const clampedX = Math.max(0, Math.min(offsetX, imgW - cropSide));
    const clampedY = Math.max(0, Math.min(offsetY, imgH - cropSide));

    const outSize = 240;
    const canvas = document.createElement('canvas');
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext('2d')!;

    ctx.drawImage(img, clampedX, clampedY, cropSide, cropSide, 0, 0, outSize, outSize);

    setAvatarDraft(canvas.toDataURL('image/jpeg', 0.8));
    setProfileSuccess(false);
    setCropSrc(null);
  }, [cropSrc, cropX, cropY, cropScale]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const src = reader.result as string;
      const img = new Image();
      img.onload = () => {
        cropImgRef.current = img;
        const viewSize = CROP_SIZE;
        const coverScale = Math.max(viewSize / img.naturalWidth, viewSize / img.naturalHeight);
        setMinCropScale(coverScale);
        const initScale = coverScale * 1.1;
        const displayW = img.naturalWidth * initScale;
        const displayH = img.naturalHeight * initScale;
        setCropScale(initScale);
        setCropX((displayW - viewSize) / -2);
        setCropY((displayH - viewSize) / -2);
        setCropSrc(src);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);

    e.target.value = '';
  };

  const onCropPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    setDragging(true);
    dragRef.current = { startX: e.clientX, startY: e.clientY, imgX: cropX, imgY: cropY };
  };

  const onCropPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setCropX(dragRef.current.imgX + dx);
    setCropY(dragRef.current.imgY + dy);
  };

  const onCropPointerUp = () => {
    setDragging(false);
  };

  const handleZoom = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!cropImgRef.current) return;
    const newScale = parseFloat(e.target.value);
    const viewSize = CROP_SIZE;
    const prevDisplayW = cropImgRef.current.naturalWidth * cropScale;
    const prevDisplayH = cropImgRef.current.naturalHeight * cropScale;
    const newDisplayW = cropImgRef.current.naturalWidth * newScale;
    const newDisplayH = cropImgRef.current.naturalHeight * newScale;

    const cx = viewSize / 2 - cropX;
    const cy = viewSize / 2 - cropY;
    const fracX = cx / prevDisplayW;
    const fracY = cy / prevDisplayH;

    setCropScale(newScale);
    setCropX(viewSize / 2 - fracX * newDisplayW);
    setCropY(viewSize / 2 - fracY * newDisplayH);
  };

  const cancelCrop = () => {
    setCropSrc(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const validateUsername = (val: string) => {
    setUsername(val);
    setProfileSuccess(false);
    setProfileError('');
    if (val && !/^[a-zA-Z0-9_]{3,20}$/.test(val)) {
      setUsernameError('3-20 characters (letters, numbers, underscores, no spaces)');
    } else {
      setUsernameError('');
    }
  };

  const validateEmailInput = (val: string) => {
    setEmail(val);
    setProfileSuccess(false);
    setProfileError('');
    setEmailError(emailFormatError(val) || '');
  };

  const handleProfileSave = () => {
    if (!socket || !username || usernameError || emailError || profileSaving) return;
    const emailErr = emailFormatError(email);
    if (emailErr) {
      setEmailError(emailErr);
      return;
    }
    if (profileResultHandlerRef.current) {
      socket.off('profile:updateResult', profileResultHandlerRef.current);
      profileResultHandlerRef.current = null;
    }
    setProfileSaving(true);
    setProfileSuccess(false);
    setProfileError('');
    const handler = (result: { success?: boolean; error?: string; username?: string }) => {
      profileResultHandlerRef.current = null;
      setProfileSaving(false);
      if (result?.error) {
        setProfileError(result.error);
        return;
      }
      const savedUsername = result?.username || username;
      const cleanEmail = email.trim();
      setUsername(savedUsername);
      setEmail(cleanEmail);
      updateUser({ username: savedUsername, avatar: avatarDraft, email: cleanEmail });
      setProfileSuccess(true);
    };
    profileResultHandlerRef.current = handler;
    socket.once('profile:updateResult', handler);
    socket.emit('profile:update', { username, avatar: avatarDraft, email: email.trim() });
  };

  const handleDelete = async () => {
    const cleanPassword = password.trim();
    if (!cleanPassword || !confirmed) return;
    setDeleting(true);
    setError('');

    try {
      const res = await fetch(apiUrl('/api/auth/delete-account'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: cleanPassword }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Failed to delete account');
        setDeleting(false);
        return;
      }

      setDeleted(true);
      localStorage.removeItem('echoza-token');
      localStorage.removeItem('echoza-refresh-token');
      setTimeout(() => {
        window.location.href = '/signup';
      }, 1500);
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
      setDeleting(false);
    }
  };

  if (deleted) {
    return (
      <Overlay onClick={onClose}>
        <Modal onClick={e => e.stopPropagation()}>
          <Body style={{ textAlign: 'center', padding: '40px 24px' }}>
            <FiTrash2 size={40} style={{ color: '#FF3B5C', marginBottom: 16 }} />
            <h3 style={{ margin: '0 0 8px', fontSize: 18 }}>Account Deleted</h3>
            <p style={{ color: '#888', fontSize: 14, margin: 0 }}>
              Your account has been permanently deleted. Redirecting...
            </p>
          </Body>
        </Modal>
      </Overlay>
    );
  }

  return (
    <>
      {cropSrc && (
        <CropOverlay onClick={e => e.stopPropagation()}>
          <CropTitle>Drag to position your photo</CropTitle>
          <CropContainer
            onPointerDown={onCropPointerDown}
            onPointerMove={onCropPointerMove}
            onPointerUp={onCropPointerUp}
            onPointerLeave={onCropPointerUp}
          >
            <CropImage
              src={cropSrc || undefined}
              $x={cropX}
              $y={cropY}
              $dw={(cropImgRef.current?.naturalWidth || CROP_SIZE) * cropScale}
              $dh={(cropImgRef.current?.naturalHeight || CROP_SIZE) * cropScale}
            />
            <GridOverlay />
            <CropRing />
          </CropContainer>
          <ZoomSlider
            type="range"
            min={minCropScale}
            max={minCropScale * 2.5}
            step={(minCropScale * 1.5) / 100}
            value={cropScale}
            onChange={handleZoom}
          />
          <PreviewLabel>Preview</PreviewLabel>
          <PreviewCanvas ref={previewCanvasRef} />
          <CropControls>
            <Button variant="secondary" onClick={cancelCrop}>Cancel</Button>
            <Button onClick={finishCrop}>
              <FiCheck style={{ marginRight: 4 }} /> Apply
            </Button>
          </CropControls>
        </CropOverlay>
      )}

      <Overlay onClick={onClose}>
      <Modal onClick={e => e.stopPropagation()}>
        <Header>
          <Title>Settings</Title>
          <CloseBtn onClick={onClose}>
            <FiX />
          </CloseBtn>
        </Header>

        <Body>
          <Section>
            <SectionTitle>Edit Profile</SectionTitle>
            <SectionDesc>
              Change your photo, username, or recovery email.
            </SectionDesc>
            <ProfileRow>
              <Avatar username={username || user?.username} src={avatarDraft} size={60} />
              <ProfileInfo>
                <ProfileName>
                  {username || 'User'}
                  <VerifiedBadge username={user?.username} />
                </ProfileName>
                <ProfileLabel>Your account</ProfileLabel>
                <ChangePhotoBtn onClick={() => fileInputRef.current?.click()}>
                  <FiCamera size={13} /> Change photo
                </ChangePhotoBtn>
              </ProfileInfo>
            </ProfileRow>
            <HiddenInput ref={fileInputRef} type="file" accept="image/*" onChange={handlePhotoChange} />
            <ProfileForm>
              {profileSuccess && (
                <SuccessMsg style={{ background: 'rgba(34, 197, 94, 0.1)', color: '#22C55E', marginBottom: 0 }}>
                  Profile updated!
                </SuccessMsg>
              )}
              {profileError && <ErrorMsg style={{ textAlign: 'left' }}>{profileError}</ErrorMsg>}
              <Input
                label="Username"
                placeholder="3-20 chars, no spaces"
                value={username}
                onChange={validateUsername}
                error={usernameError}
                disabled={isLocked}
              />
              <Input
                label="Email (for password recovery)"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={validateEmailInput}
                error={emailError}
              />
              <Button
                onClick={handleProfileSave}
                disabled={profileSaving || !username || !!usernameError || !!emailError}
                fullWidth
              >
                {profileSaving ? 'Saving...' : 'Save Profile'}
              </Button>
            </ProfileForm>
          </Section>

          <Section ref={authSectionRef}>
            <SectionTitle>Authenticator recovery</SectionTitle>
            <SectionDesc>
              Use Google Authenticator or another authenticator app to reset your password with a 6-digit code. This works when you cannot get an email code.
            </SectionDesc>
            {totpError && <ErrorMsg style={{ textAlign: 'left', marginBottom: 12 }}>{totpError}</ErrorMsg>}
            {totpNotice && (
              <SuccessMsg style={{ background: 'rgba(34, 197, 94, 0.1)', color: '#22C55E' }}>
                {totpNotice}
              </SuccessMsg>
            )}
            {totpBackupCodes ? (
              <>
                <SuccessMsg style={{ background: 'rgba(34, 197, 94, 0.1)', color: '#22C55E' }}>
                  Authenticator recovery is on. Save these backup codes. Each code works once. They will not be shown again.
                </SuccessMsg>
                <TotpCodesGrid>
                  {totpBackupCodes.map(c => (
                    <TotpBackupCode key={c}>{c}</TotpBackupCode>
                  ))}
                </TotpCodesGrid>
                <Button variant="secondary" onClick={dismissBackupCodes} fullWidth>
                  I saved my backup codes
                </Button>
              </>
            ) : totpSetup ? (
              <>
                <TotpQrBox>
                  <TotpQrImg src={totpSetup.qr} alt="Authenticator QR code" />
                </TotpQrBox>
                <TotpHelp>
                  Scan this QR code in Google Authenticator. Or add this key by hand:
                </TotpHelp>
                <TotpSecretBox>{totpSetup.secret}</TotpSecretBox>
                <Input
                  label="6-digit code from the app"
                  placeholder="000000"
                  value={totpCode}
                  onChange={v => setTotpCode(v.replace(/\D/g, '').slice(0, 6))}
                  disabled={totpBusy}
                />
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <Button variant="secondary" onClick={cancelTotpSetup} disabled={totpBusy} fullWidth>
                    Cancel
                  </Button>
                  <Button onClick={confirmTotpSetup} disabled={totpBusy || totpCode.length !== 6} fullWidth>
                    {totpBusy ? 'Checking...' : 'Turn on'}
                  </Button>
                </div>
              </>
            ) : totpStatus?.enabled ? (
              <TotpStatusRow>
                <TotpStatusText>
                  <strong>On</strong>
                  <span>
                    {totpStatus.backupCodesRemaining} backup{' '}
                    {totpStatus.backupCodesRemaining === 1 ? 'code' : 'codes'} left
                  </span>
                </TotpStatusText>
                <Button variant="secondary" size="sm" onClick={turnOffTotp} disabled={totpBusy}>
                  Turn off
                </Button>
              </TotpStatusRow>
            ) : (
              <Button variant="primary" onClick={startTotpSetup} disabled={totpBusy} fullWidth>
                <FiShield /> {totpBusy ? 'Loading...' : 'Set up authenticator'}
              </Button>
            )}
            <TotpLoginRow>
              <TotpStatusText>
                <strong>Require code on login</strong>
                <span>
                  {totpStatus?.enabled
                    ? 'Ask for a 6-digit code from your authenticator app each time you log in.'
                    : 'Turn on authenticator recovery first.'}
                </span>
              </TotpStatusText>
              <Switch
                $on={!!totpStatus?.requireLogin}
                onClick={toggleRequireLogin}
                disabled={!totpStatus?.enabled || totpBusy}
                aria-label="Require authenticator code on login"
                style={!totpStatus?.enabled ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
              />
            </TotpLoginRow>
          </Section>

          <AppearanceRow>
            <RowLabel>
              {isDark ? <FiMoon /> : <FiSun />}
              Dark mode
            </RowLabel>
            <Switch $on={isDark} onClick={toggleTheme} aria-label="Toggle dark mode" />
          </AppearanceRow>

          <Section>
            <SectionTitle>Notifications</SectionTitle>
            <SectionDesc>
              Receive a push notification when someone messages or calls you.
            </SectionDesc>

            <NotifRow>
              <NotifIconBox $on={permKind === 'on'}>
                {permKind === 'on' ? <FiBell /> : <FiBellOff />}
              </NotifIconBox>
              <NotifText>
                <NotifTitle>
                  {permission === 'unsupported' && 'Notifications unsupported in this browser'}
                  {permKind === 'on' && 'Notifications are on'}
                  {permKind === 'off' && iOS && !standalone && 'Notifications require PWA install'}
                  {permKind === 'off' && !(iOS && !standalone) && 'Notifications are off'}
                  {permKind === 'blocked' && 'Notifications are blocked'}
                </NotifTitle>
                <NotifDesc>
                  {permKind === 'on' && `Subscribed to push${subscribed ? ' on this device' : ' on another device'}.`}
                  {permKind === 'off' && iOS && !standalone && 'Open this site in Safari, tap the Share button, then "Add to Home Screen". Open the installed app to grant notifications.'}
                  {permKind === 'off' && !(iOS && !standalone) && 'Tap "Enable notifications" to receive messages and calls.'}
                  {permKind === 'blocked' && 'To re-enable, change your notification settings for this website, then reload.'}
                  {permission === 'unsupported' && 'Try Chrome, Firefox, Edge, or install Echoza as a PWA on iOS.'}
                </NotifDesc>
              </NotifText>
            </NotifRow>

            {iOS && !standalone && (
              <InstallHint>
                iOS Safari restricts push notifications to apps installed to the home screen. Add Echoza to your home screen from the Share menu, then re-open the installed app.
              </InstallHint>
            )}

            <Button
              variant="primary"
              onClick={enableNotifications}
              disabled={notifBusy || permission === 'denied' || permission === 'unsupported'}
              fullWidth
              style={{ marginBottom: 8 }}
            >
              {permission === 'granted' ? 'Refresh notifications' : 'Enable notifications'}
            </Button>

            <Button
              variant="secondary"
              onClick={sendTestPush}
              disabled={notifBusy || permission !== 'granted'}
              fullWidth
            >
              Send test push
            </Button>

            {notifMsg && (
              <SuccessMsg
                style={{
                  marginTop: 12,
                  background: notifMsg.kind === 'ok' ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                  color: notifMsg.kind === 'ok' ? '#22C55E' : '#EF4444',
                }}
              >
                {notifMsg.text}
              </SuccessMsg>
            )}
          </Section>

          <Section>
            <SectionTitle>
              <FiSmartphone style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Log In Any Other Device
            </SectionTitle>
            <SectionDesc>
              Pair a new phone, tablet, or laptop. The new device will get full access to your Echoza account. Same conversations, contacts, and message history.
            </SectionDesc>
            <Button
              variant="primary"
              onClick={() => setShowPairing(true)}
              fullWidth
            >
              <FiSmartphone /> Start Device Log In
            </Button>
          </Section>

          {step === 'initial' ? (
            <Section>
              <SectionTitle>Account</SectionTitle>
              <SectionDesc>
                Manage your account settings. Deleting your account is permanent
                and cannot be undone.
              </SectionDesc>
              <WideActionBtn onClick={() => { if (window.confirm('Log out of Echoza?')) logout(); }}>
                <FiLogOut /> Log out
              </WideActionBtn>
              <WideActionBtn $white onClick={() => setStep('confirm')}>
                <FiTrash2 /> Delete account
              </WideActionBtn>
            </Section>
          ) : (
            <Section>
              <SectionTitle style={{ color: '#FF3B5C' }}>
                <FiAlertTriangle style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Delete Account
              </SectionTitle>
              <SectionDesc>
                This will permanently delete{' '}
                <strong>{user?.username}</strong> and all associated data.
                This action cannot be undone.
              </SectionDesc>

              <DangerBox>
                <DangerHeader>
                  <FiAlertTriangle size={16} />
                  Confirm deletion
                </DangerHeader>
                <PasswordInput
                  label="Enter your password to confirm"
                  placeholder="Your password"
                  value={password}
                  onChange={setPassword}
                />
                <div style={{ marginTop: 12 }}>
                  <ConfirmCheckbox>
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={e => setConfirmed(e.target.checked)}
                    />
                    I understand this is permanent and cannot be undone
                  </ConfirmCheckbox>
                </div>
              </DangerBox>

              {error && <ErrorMsg style={{ marginTop: 12 }}>{error}</ErrorMsg>}
            </Section>
          )}
        </Body>

        {step === 'confirm' && (
          <Footer>
            <Button variant="secondary" onClick={() => { setStep('initial'); setPassword(''); setConfirmed(false); setError(''); }}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={handleDelete}
              disabled={deleting || !password || !confirmed}
            >
              {deleting ? 'Deleting...' : 'Permanently delete'}
            </Button>
          </Footer>
        )}
      </Modal>
      {showPairing && <PairingHost onClose={() => setShowPairing(false)} />}
      </Overlay>
    </>
  );
}

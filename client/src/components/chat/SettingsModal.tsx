import { useState, useEffect, useRef } from 'react';
import styled, { keyframes } from 'styled-components';
import { Avatar, Button, Input, PasswordInput } from '../common';
import { FiX, FiAlertTriangle, FiTrash2, FiBell, FiBellOff, FiSmartphone, FiCamera, FiCheck, FiLogOut, FiMoon, FiSun } from 'react-icons/fi';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useSocket } from '../../contexts/SocketContext';
import { apiUrl } from '../../utils/api';
import { isIOS, isIOSStandalone, canIOSReceivePush } from '../../utils/iosCapability';
import PairingHost from '../pair/PairingHost';

interface SettingsModalProps {
  onClose: () => void;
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

const ToggleBtn = styled.button<{ $on: boolean }>`
  position: relative;
  width: 48px;
  height: 28px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  background: ${({ $on, theme }) => ($on ? theme.colors.primary.echoBlue : theme.colors.bg.hover)};
  transition: background 0.2s ease;
  flex-shrink: 0;

  &::after {
    content: '';
    position: absolute;
    top: 3px;
    left: ${({ $on }) => ($on ? '23px' : '3px')};
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #fff;
    transition: left 0.2s ease;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  }
`;

const Footer = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.spacing.sm};
  padding: ${({ theme }) => theme.spacing.lg};
  border-top: 1px solid ${({ theme }) => theme.colors.border};
`;

const ProfileAvatarSection = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: ${({ theme }) => theme.spacing.lg};
`;

const ChangePhotoBtn = styled.button`
  margin-top: ${({ theme }) => theme.spacing.sm};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: ${({ theme }) => theme.radius.pill};
  border: 1px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme }) => theme.colors.bg.input};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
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

const ProfileSuccess = styled.div`
  background: rgba(34, 197, 94, 0.12);
  color: #22C55E;
  padding: 10px 14px;
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: ${({ theme }) => theme.font.size.sm};
  text-align: center;
`;

const CROP_SIZE = 280;

const CropOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1100;
  background: rgba(0, 0, 0, 0.85);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  animation: fadeIn 0.2s ease;
`;

const CropHint = styled.p`
  position: relative;
  z-index: 1;
  color: white;
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 20px;
  text-align: center;
`;

const CropStage = styled.div`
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

const CropGrid = styled.div`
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

const CropRange = styled.input`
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
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  }

  &::-moz-range-thumb {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: white;
    cursor: pointer;
    border: none;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  }
`;

const CropLabel = styled.p`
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

const CropCanvas = styled.canvas`
  position: relative;
  z-index: 1;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.25);
  flex-shrink: 0;
`;

const CropActions = styled.div`
  position: relative;
  z-index: 1;
  display: flex;
  gap: 20px;
  margin-top: 24px;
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

const StatusPill = styled.span<{ $kind: 'on' | 'off' | 'blocked' | 'unsupported' }>`
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  letter-spacing: 0.4px;
  text-transform: uppercase;
  color: white;
  background: ${({ $kind }) =>
    $kind === 'on' ? '#22C55E'
    : $kind === 'off' ? '#F59E0B'
    : $kind === 'blocked' ? '#EF4444'
    : '#6B7280'};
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

const LOCKED_USERNAMES = ['Arnav_Echoza', 'Adi'];
const EMAIL_REGEX = /^[A-Za-z0-9!#$%&'*+\/=?^_`{|}~.-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

function validateEmailInput(value: string): string {
  const email = value.trim();
  if (!email) return '';
  if (email.length > 254 || /\s/.test(email) || email.includes('..') || !EMAIL_REGEX.test(email)) {
    return 'Enter a valid email address';
  }
  return '';
}

interface ProfileUpdateResult {
  success?: boolean;
  error?: string;
  username?: string;
  avatar?: string;
  email?: string;
}

function getCropSourceRect(img: HTMLImageElement, zoom: number, x: number, y: number) {
  const cropSize = CROP_SIZE / zoom;
  return {
    cropSize,
    sx: Math.max(0, Math.min(-x / zoom, img.naturalWidth - cropSize)),
    sy: Math.max(0, Math.min(-y / zoom, img.naturalHeight - cropSize)),
  };
}

function clampCropPosition(img: HTMLImageElement, zoom: number, x: number, y: number) {
  const minX = Math.min(0, CROP_SIZE - img.naturalWidth * zoom);
  const minY = Math.min(0, CROP_SIZE - img.naturalHeight * zoom);
  return {
    x: Math.max(minX, Math.min(0, x)),
    y: Math.max(minY, Math.min(0, y)),
  };
}

function ProfileSettings() {
  const { user, updateUser } = useAuth();
  const { socket } = useSocket();
  const [username, setUsername] = useState(user?.username || '');
  const [email, setEmail] = useState(user?.email || '');
  const [avatar, setAvatar] = useState(user?.avatar || '');
  const [usernameError, setUsernameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [profileError, setProfileError] = useState('');
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);

  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [imgX, setImgX] = useState(0);
  const [imgY, setImgY] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [minZoom, setMinZoom] = useState(1);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef({ startX: 0, startY: 0, imgX: 0, imgY: 0 });
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const emailDirtyRef = useRef(false);
  const socketRef = useRef(socket);
  socketRef.current = socket;
  const successTimerRef = useRef<number | null>(null);
  const pendingProfileResultRef = useRef<((result: ProfileUpdateResult) => void) | null>(null);
  const pendingProfileTimeoutRef = useRef<number | null>(null);

  const usernameLocked = LOCKED_USERNAMES.includes(user?.username || '');

  useEffect(() => {
    if (!emailDirtyRef.current && user?.email !== undefined) {
      setEmail(user.email || '');
    }
  }, [user?.email]);

  useEffect(() => {
    return () => {
      if (pendingProfileResultRef.current) {
        socketRef.current?.off('profile:updateResult', pendingProfileResultRef.current);
        pendingProfileResultRef.current = null;
      }
      if (pendingProfileTimeoutRef.current !== null) {
        window.clearTimeout(pendingProfileTimeoutRef.current);
        pendingProfileTimeoutRef.current = null;
      }
      if (successTimerRef.current !== null) {
        window.clearTimeout(successTimerRef.current);
        successTimerRef.current = null;
      }
    };
  }, []);

  const clearPendingProfileRequest = () => {
    if (pendingProfileResultRef.current) {
      socketRef.current?.off('profile:updateResult', pendingProfileResultRef.current);
      pendingProfileResultRef.current = null;
    }
    if (pendingProfileTimeoutRef.current !== null) {
      window.clearTimeout(pendingProfileTimeoutRef.current);
      pendingProfileTimeoutRef.current = null;
    }
  };

  const dismissSuccess = () => {
    if (successTimerRef.current !== null) {
      window.clearTimeout(successTimerRef.current);
      successTimerRef.current = null;
    }
    setSuccess(false);
  };

  useEffect(() => {
    if (!cropSrc || !imgRef.current || !canvasRef.current) return;
    const img = imgRef.current;
    const { sx, sy, cropSize } = getCropSourceRect(img, zoom, imgX, imgY);
    const canvas = canvasRef.current;
    canvas.width = 72;
    canvas.height = 72;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 72, 72);
    ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, 72, 72);
  }, [cropSrc, imgX, imgY, zoom]);

  const handleUsernameChange = (val: string) => {
    setUsername(val);
    dismissSuccess();
    setProfileError('');
    if (val && !/^[a-zA-Z0-9_]{3,20}$/.test(val)) {
      setUsernameError('3-20 characters (letters, numbers, underscores, no spaces)');
    } else {
      setUsernameError('');
    }
  };

  const handleEmailChange = (val: string) => {
    setEmail(val);
    emailDirtyRef.current = true;
    dismissSuccess();
    setProfileError('');
    setEmailError(validateEmailInput(val));
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => setProfileError('Could not read that image. Try another photo.');
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        setProfileError('Could not read that image. Try another photo.');
        return;
      }
      const img = new Image();
      img.onload = () => {
        imgRef.current = img;
        const fit = Math.max(CROP_SIZE / img.naturalWidth, CROP_SIZE / img.naturalHeight);
        const initialZoom = fit * 1.1;
        setMinZoom(fit);
        setZoom(initialZoom);
        setImgX((img.naturalWidth * initialZoom - CROP_SIZE) / -2);
        setImgY((img.naturalHeight * initialZoom - CROP_SIZE) / -2);
        setCropSrc(result);
        dismissSuccess();
        setProfileError('');
      };
      img.onerror = () => {
        imgRef.current = null;
        setCropSrc(null);
        setProfileError('Could not load that image. Try another photo.');
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
    dragRef.current = { startX: e.clientX, startY: e.clientY, imgX, imgY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const img = imgRef.current;
    if (!img) return;
    const next = clampCropPosition(
      img,
      zoom,
      dragRef.current.imgX + e.clientX - dragRef.current.startX,
      dragRef.current.imgY + e.clientY - dragRef.current.startY,
    );
    setImgX(next.x);
    setImgY(next.y);
  };

  const handlePointerUp = () => {
    setDragging(false);
  };

  const handleZoomChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextZoom = parseFloat(e.target.value);
    const img = imgRef.current;
    if (!img) return;
    const oldWidth = img.naturalWidth * zoom;
    const oldHeight = img.naturalHeight * zoom;
    const centerX = CROP_SIZE / 2 - imgX;
    const centerY = CROP_SIZE / 2 - imgY;
    const relX = centerX / oldWidth;
    const relY = centerY / oldHeight;
    const next = clampCropPosition(
      img,
      nextZoom,
      CROP_SIZE / 2 - relX * img.naturalWidth * nextZoom,
      CROP_SIZE / 2 - relY * img.naturalHeight * nextZoom,
    );
    setZoom(nextZoom);
    setImgX(next.x);
    setImgY(next.y);
  };

  const cancelCrop = () => {
    setCropSrc(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const applyCrop = () => {
    const img = imgRef.current;
    if (!cropSrc || !img) return;
    const { sx, sy, cropSize } = getCropSourceRect(img, zoom, imgX, imgY);
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, 240, 240);
    setAvatar(canvas.toDataURL('image/jpeg', 0.8));
    setCropSrc(null);
    dismissSuccess();
    setProfileError('');
  };

  const handleSave = () => {
    const cleanUsername = username.trim();
    const cleanEmail = email.trim();
    const emailValidation = validateEmailInput(cleanEmail);
    if (emailValidation) {
      setEmailError(emailValidation);
      return;
    }
    if (!socket || saving || usernameError || emailError || !cleanUsername) return;
    clearPendingProfileRequest();
    if (successTimerRef.current !== null) {
      window.clearTimeout(successTimerRef.current);
      successTimerRef.current = null;
    }
    setSaving(true);
    setSuccess(false);
    setProfileError('');
    const handleResult = (result: ProfileUpdateResult) => {
      clearPendingProfileRequest();
      setSaving(false);
      if (!result || result.success === false || result.error) {
        setProfileError(result?.error || 'Could not update profile. Please try again.');
        return;
      }
      const savedUsername = result.username || cleanUsername;
      const savedEmail = typeof result.email === 'string' ? result.email : cleanEmail;
      setUsername(savedUsername);
      setEmail(savedEmail);
      emailDirtyRef.current = false;
      updateUser({ username: savedUsername, avatar, email: savedEmail });
      setSuccess(true);
      successTimerRef.current = window.setTimeout(() => {
        successTimerRef.current = null;
        setSuccess(false);
      }, 3000);
    };
    pendingProfileResultRef.current = handleResult;
    socket.on('profile:updateResult', handleResult);
    pendingProfileTimeoutRef.current = window.setTimeout(() => {
      clearPendingProfileRequest();
      setSaving(false);
      setProfileError('Profile update timed out. Please try again.');
    }, 15000);
    socket.emit('profile:update', { username: cleanUsername, avatar, email: cleanEmail });
  };

  return (
    <>
      <Section>
        <SectionTitle>Profile</SectionTitle>
        <SectionDesc>Change your profile icon, username, or email.</SectionDesc>

        <ProfileAvatarSection>
          <Avatar username={username} src={avatar} size={72} />
          <ChangePhotoBtn type="button" onClick={() => fileInputRef.current?.click()}>
            <FiCamera /> Change photo
          </ChangePhotoBtn>
        </ProfileAvatarSection>

        <HiddenInput ref={fileInputRef} type="file" accept="image/*" onChange={handlePhotoChange} />

        <ProfileForm>
          {success && <ProfileSuccess>Profile updated!</ProfileSuccess>}
          {profileError && <ErrorMsg>{profileError}</ErrorMsg>}
          <Input
            label="Username"
            placeholder="3-20 chars, no spaces"
            value={username}
            onChange={handleUsernameChange}
            error={usernameError}
            disabled={usernameLocked}
          />
          <Input
            label="Email (for password recovery)"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={handleEmailChange}
            error={emailError}
          />
          <Button
            onClick={handleSave}
            disabled={!socket || saving || !!usernameError || !!emailError || !username.trim()}
            fullWidth
          >
            {saving ? 'Saving...' : 'Save profile'}
          </Button>
        </ProfileForm>
      </Section>

      {cropSrc && (
        <CropOverlay role="dialog" aria-modal="true" aria-label="Crop profile photo" onClick={e => e.stopPropagation()}>
          <CropHint>Drag to position your photo</CropHint>
          <CropStage
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
          >
            <CropImage
              src={cropSrc}
              alt=""
              $x={imgX}
              $y={imgY}
              $dw={(imgRef.current?.naturalWidth || CROP_SIZE) * zoom}
              $dh={(imgRef.current?.naturalHeight || CROP_SIZE) * zoom}
            />
            <CropGrid />
            <CropRing />
          </CropStage>
          <CropRange
            type="range"
            aria-label="Zoom photo"
            min={minZoom}
            max={minZoom * 2.5}
            step={(minZoom * 1.5) / 100}
            value={zoom}
            onChange={handleZoomChange}
          />
          <CropLabel>Preview</CropLabel>
          <CropCanvas ref={canvasRef} />
          <CropActions>
            <Button variant="secondary" onClick={cancelCrop}>Cancel</Button>
            <Button onClick={applyCrop}><FiCheck style={{ marginRight: 4 }} /> Apply</Button>
          </CropActions>
        </CropOverlay>
      )}
    </>
  );
}

export default function SettingsModal({ onClose }: SettingsModalProps) {
  const { user, logout } = useAuth();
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

  const permKind: 'on' | 'off' | 'blocked' =
    permission === 'granted' ? (subscribed ? 'on' : 'off')
    : permission === 'denied' ? 'blocked'
    : 'off';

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
    <Overlay onClick={onClose}>
      <Modal onClick={e => e.stopPropagation()}>
        <Header>
          <Title>Settings</Title>
          <CloseBtn onClick={onClose}>
            <FiX />
          </CloseBtn>
        </Header>

        <Body>
          <ProfileSettings />

          <Section>
            <SectionTitle>Appearance</SectionTitle>
            <NotifRow>
              <NotifIconBox $on={isDark}>
                {isDark ? <FiMoon /> : <FiSun />}
              </NotifIconBox>
              <NotifText>
                <NotifTitle>Dark mode</NotifTitle>
                <NotifDesc>Use the darker theme on this device.</NotifDesc>
              </NotifText>
              <ToggleBtn $on={isDark} onClick={toggleTheme} aria-label="Toggle dark mode" />
            </NotifRow>
          </Section>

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
              <StatusPill $kind={permKind}>
                {permission === 'granted' ? 'On' : permission === 'denied' ? 'Blocked' : permission === 'default' ? 'Off' : 'N/A'}
              </StatusPill>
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
              Pair a new phone, tablet, or laptop. The new device will get full access to your Echoza account — same conversations, contacts, and message history.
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
              <Button
                variant="secondary"
                onClick={() => { if (window.confirm('Log out of Echoza?')) logout(); }}
                fullWidth
                style={{ marginBottom: 8 }}
              >
                <FiLogOut /> Log out
              </Button>
              <Button
                variant="danger"
                onClick={() => setStep('confirm')}
                fullWidth
              >
                <FiTrash2 /> Delete account
              </Button>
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
  );
}

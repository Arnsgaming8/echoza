import styled, { keyframes } from 'styled-components';
import { useNavigate } from 'react-router-dom';
import { FiMenu, FiPhone, FiVideo, FiSmile, FiSend } from 'react-icons/fi';
import { Avatar, Button } from '../components/common';

const Wrapper = styled.div`
  display: flex;
  flex-direction: column;
  background: transparent;
  position: relative;
  overflow: hidden;
`;

const Header = styled.header`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 2;
  max-width: 1080px;
  width: 100%;
  margin: 0 auto;
  padding: 24px ${({ theme }) => theme.spacing.xl} 0;

  @media (max-width: 768px) {
    padding: 18px 20px 0;
  }
`;

const HeaderLogo = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: ${({ theme }) => theme.font.display};
  font-size: 28px;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: 0.5px;

  @media (max-width: 768px) {
    transform: scale(0.85);
    transform-origin: left center;
  }
`;

const HeaderLogoImg = styled.img`
  width: 34px;
  height: 34px;
  display: block;
`;

const Hero = styled.div`
  min-height: 100vh;
  display: flex;
  align-items: center;
  padding: ${({ theme }) => theme.spacing.xl};
  padding-top: 80px;
  position: relative;
  overflow: hidden;
`;

const HeroContent = styled.div`
  display: flex;
  align-items: center;
  gap: 64px;
  max-width: 1080px;
  width: 100%;
  margin: 0 auto;
  z-index: 1;

  @media (max-width: 768px) {
    flex-direction: column-reverse;
    text-align: left;
    gap: 36px;
    padding-top: 20px;
  }
`;

const TextCol = styled.div`
  flex: 1.15;
  animation: fadeIn 0.5s ease;
`;

const Eyebrow = styled.div`
  display: flex;
  width: fit-content;
  align-items: center;
  gap: 8px;
  font-family: ${({ theme }) => theme.font.display};
  font-size: 17px;
  letter-spacing: 0.4px;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  transform: rotate(-1.5deg);
  transform-origin: left center;
  margin-bottom: 10px;

  &::before {
    content: '';
    width: 18px;
    height: 1.5px;
    background: ${({ theme }) => theme.colors.primary.echoBlue};
  }
`;

const TitleWrap = styled.div`
  display: inline-flex;
  flex-direction: column;
  margin-bottom: ${({ theme }) => theme.spacing.md};
`;

const Title = styled.h1`
  font-family: ${({ theme }) => theme.font.display};
  font-size: clamp(48px, 8vw, 78px);
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.primary};
  line-height: 0.95;
  letter-spacing: 0.5px;
`;

const Underline = styled.svg`
  width: min(230px, 60%);
  height: 16px;
  margin-top: 4px;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  overflow: visible;
`;

const Tagline = styled.p`
  font-size: clamp(17px, 2.2vw, 20px);
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-bottom: 18px;
  line-height: 1.55;
  max-width: 420px;
`;

const Blurb = styled.p`
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing.xl};
  line-height: 1.65;
  max-width: 380px;
  padding-left: 12px;
  border-left: 1.5px solid ${({ theme }) => theme.colors.border}55;

  span {
    font-family: ${({ theme }) => theme.font.display};
    color: ${({ theme }) => theme.colors.primary.echoBlue};
    font-size: 16px;
    letter-spacing: 0.3px;
  }
`;

const Buttons = styled.div`
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: ${({ theme }) => theme.spacing.xl};
`;

const MakerPill = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 6px 12px 6px 6px;
  background: ${({ theme }) => theme.colors.bg.card};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  box-shadow: ${({ theme }) => theme.shadow.sm};
  font-size: ${({ theme }) => theme.font.size.xs};
  letter-spacing: 0.4px;
  color: ${({ theme }) => theme.colors.text.secondary};
`;

const MakerImg = styled.img`
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 1px solid ${({ theme }) => theme.colors.border};
  object-fit: cover;
`;

const MakerName = styled.span`
  color: ${({ theme }) => theme.colors.text.primary};
  font-weight: ${({ theme }) => theme.font.weight.medium};
`;

const PreviewCol = styled.div`
  flex: 0.85;
  display: flex;
  align-items: center;
  justify-content: center;
  animation: fadeIn 0.7s ease 0.15s both;
  position: relative;

  @media (max-width: 768px) {
    width: 100%;
  }
`;

const PhoneCard = styled.div`
  position: relative;
  width: 360px;
  max-width: 100%;
  height: 556px;
  background: ${({ theme }) => theme.colors.bg.card};
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  box-shadow: ${({ theme }) => theme.shadow.lg};
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transform: rotate(-1.5deg);

  @media (max-width: 768px) {
    width: min(310px, calc(100vw - 40px));
    height: 490px;
  }

  @media (max-width: 380px) {
    width: min(280px, calc(100vw - 28px));
    height: 450px;
    transform: rotate(-1deg);
  }
`;

const CardHeader = styled.div`
  height: 54px;
  min-height: 54px;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 0 12px;
  border-bottom: 1.5px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme }) => theme.colors.bg.sidebar};

  @media (max-width: 480px) {
    gap: 7px;
    padding: 0 10px;
  }
`;

const CardHeaderIcon = styled.span`
  display: flex;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 16px;
  flex-shrink: 0;
`;

const CardLogo = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: ${({ theme }) => theme.font.display};
  font-size: 17px;
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: 0.5px;
  flex-shrink: 0;
`;

const CardLogoImg = styled.img`
  width: 18px;
  height: 18px;
  display: block;
`;

const CardContact = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 9px;
  border-left: 1.5px solid ${({ theme }) => theme.colors.border}55;
  min-width: 0;
  flex: 1;
`;

const CardContactName = styled.span`
  display: block;
  font-size: 12px;
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const CardOnline = styled.span`
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  letter-spacing: 0.4px;
  color: ${({ theme }) => theme.colors.text.secondary};
`;

const OnlineDot = styled.span`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.secondary.mintGlow};
  flex-shrink: 0;
`;

const CardActions = styled.div`
  display: flex;
  gap: 10px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 14px;
  flex-shrink: 0;

  @media (max-width: 480px) {
    gap: 8px;
    font-size: 13px;
  }
`;

const ChatBody = styled.div`
  flex: 1;
  padding: 16px 14px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background-image: repeating-linear-gradient(
    to bottom,
    transparent 0,
    transparent 27px,
    ${({ theme }) => theme.colors.border}12 27px,
    ${({ theme }) => theme.colors.border}12 28px
  );
`;

const MessageRow = styled.div<{ $sent?: boolean }>`
  max-width: 84%;
  display: flex;
  flex-direction: column;
  align-items: ${({ $sent }) => ($sent ? 'flex-end' : 'flex-start')};
  align-self: ${({ $sent }) => ($sent ? 'flex-end' : 'flex-start')};
  margin-bottom: 12px;
`;

const SenderLabel = styled.span`
  font-family: ${({ theme }) => theme.font.display};
  font-size: 13px;
  letter-spacing: 0.3px;
  color: #2F4A7A;
  margin: 0 0 3px 2px;
`;

const Bubble = styled.div<{ $sent?: boolean; $pigment?: string }>`
  font-family: ${({ theme }) => theme.font.nunito};
  padding: 8px 11px;
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: 13.5px;
  line-height: 1.45;
  background: ${({ theme }) => theme.colors.bg.card};
  color: ${({ theme }) => theme.colors.text.primary};
  border-left-width: ${({ $sent }) => ($sent ? '1.5px' : '4px')};
  border-right-width: ${({ $sent }) => ($sent ? '4px' : '1.5px')};
  border-left-color: ${({ $sent, $pigment, theme }) => ($sent ? theme.colors.border : $pigment || theme.colors.primary.echoBlue)};
  border-right-color: ${({ $sent, $pigment, theme }) => ($sent ? $pigment || theme.colors.primary.echoBlue : theme.colors.border)};
  box-shadow: ${({ theme }) => theme.shadow.sm};
  word-wrap: break-word;
`;

const Meta = styled.div`
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 4px;
  padding: 0 2px;
`;

const TimeText = styled.span`
  font-size: 9px;
  letter-spacing: 0.6px;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.secondary.warmGray};
`;

const ReadText = styled.span`
  font-size: 9px;
  letter-spacing: 0.6px;
  text-transform: uppercase;
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.secondary.mintGlow};
`;

const typingBounce = keyframes`
  0%, 60%, 100% { transform: translateY(0); opacity: 0.4; }
  30% { transform: translateY(-3px); opacity: 1; }
`;

const TypingRow = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  align-self: flex-start;
`;

const TypingBubble = styled.div`
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 7px 9px;
  background: ${({ theme }) => theme.colors.bg.card};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  box-shadow: ${({ theme }) => theme.shadow.sm};
`;

const TypingDot = styled.span`
  width: 5px;
  height: 5px;
  background: ${({ theme }) => theme.colors.primary.echoBlue};
  border-radius: 50%;
  animation: ${typingBounce} 1.2s ease-in-out infinite;

  &:nth-child(2) { animation-delay: 0.15s; }
  &:nth-child(3) { animation-delay: 0.3s; }
`;

const TypingText = styled.span`
  font-family: ${({ theme }) => theme.font.display};
  font-size: 13px;
  letter-spacing: 0.3px;
  color: ${({ theme }) => theme.colors.text.secondary};
`;

const CardComposer = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px 12px;
  border-top: 1.5px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme }) => theme.colors.bg.sidebar};
`;

const ComposerInput = styled.div`
  flex: 1;
  display: flex;
  align-items: center;
  gap: 7px;
  border-bottom: 1.5px solid ${({ theme }) => theme.colors.border};
  padding: 4px 2px 6px;
  color: ${({ theme }) => theme.colors.secondary.warmGray};
  font-family: ${({ theme }) => theme.font.family};
  font-size: 12px;
`;

const ComposerIcon = styled.span`
  display: flex;
  font-size: 13px;
`;

const SendButton = styled.div`
  width: 28px;
  height: 28px;
  border-radius: 2px;
  background: ${({ theme }) => theme.colors.primary.echoBlue};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  box-shadow: 2px 2px 0 ${({ theme }) => theme.colors.border};
  color: ${({ theme }) => theme.colors.primary.softWhite};
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  flex-shrink: 0;
`;

const Features = styled.section`
  max-width: 860px;
  width: 100%;
  margin: 0 auto;
  padding: 0 32px 40px;
  z-index: 1;

  @media (max-width: 768px) {
    padding-bottom: 24px;
  }
`;

const SectionKicker = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 11px;
  letter-spacing: 1.6px;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.secondary.warmGray};
  margin-bottom: 14px;

  &::after {
    content: '';
    flex: 1;
    height: 1px;
    background: ${({ theme }) => theme.colors.border}55;
  }
`;

const FeaturesTitle = styled.h2`
  font-family: ${({ theme }) => theme.font.display};
  font-size: 34px;
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.primary};
  margin-bottom: 12px;
  letter-spacing: 0.4px;

  @media (max-width: 768px) {
    font-size: 28px;
  }
`;

const FeaturesIntro = styled.p`
  font-size: 17px;
  color: ${({ theme }) => theme.colors.text.secondary};
  max-width: 600px;
  margin: 0 0 36px;
  line-height: 1.6;
`;

const FeatureList = styled.div`
  border-top: 1.5px solid ${({ theme }) => theme.colors.border};
`;

const FeatureItem = styled.div`
  display: grid;
  grid-template-columns: 52px 200px 1fr;
  gap: 20px;
  align-items: baseline;
  padding: 22px 4px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border}55;

  @media (max-width: 768px) {
    grid-template-columns: 40px 1fr;
    gap: 6px 14px;
    padding: 18px 2px;
  }
`;

const FeatureNum = styled.span`
  font-family: ${({ theme }) => theme.font.display};
  font-size: 22px;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  letter-spacing: 0.5px;
`;

const FeatureTitle = styled.h3`
  font-family: ${({ theme }) => theme.font.family};
  font-size: 17px;
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: 0.1px;

  @media (max-width: 768px) {
    grid-column: 2;
  }
`;

const FeatureDesc = styled.p`
  font-size: 15px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.6;

  @media (max-width: 768px) {
    grid-column: 2;
  }
`;

const About = styled.section`
  max-width: 760px;
  width: 100%;
  margin: 60px auto 0;
  padding: 64px 32px 120px;
  display: flex;
  align-items: flex-start;
  gap: 40px;
  text-align: left;
  z-index: 1;

  @media (max-width: 768px) {
    flex-direction: column;
    align-items: flex-start;
    gap: 28px;
    margin-top: 40px;
    padding-bottom: 80px;
  }
`;

const PhotoFrame = styled.div`
  flex-shrink: 0;
  padding: 7px;
  background: ${({ theme }) => theme.colors.bg.card};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  box-shadow: ${({ theme }) => theme.shadow.md};
  transform: rotate(-2deg);
`;

const Photo = styled.img`
  display: block;
  width: 156px;
  height: 156px;
  border-radius: 2px;
  object-fit: cover;
  filter: grayscale(0.15) contrast(1.03);

  @media (max-width: 768px) {
    width: 132px;
    height: 132px;
  }
`;

const AboutText = styled.div`
  max-width: 460px;
`;

const AboutHeading = styled.h2`
  font-family: ${({ theme }) => theme.font.display};
  font-size: 26px;
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.primary};
  margin-bottom: 10px;
  letter-spacing: 0.4px;
`;

const AboutParagraph = styled.p`
  font-size: 16px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.65;

  & + & {
    margin-top: 10px;
  }
`;

const Signature = styled.div`
  margin-top: 18px;
  padding-top: 12px;
  border-top: 1px solid ${({ theme }) => theme.colors.border}55;
  font-family: ${({ theme }) => theme.font.display};
  font-size: 22px;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  transform: rotate(-1.5deg);
  transform-origin: left center;
`;

const FEATURES = [
  { title: 'Free voice calls', text: 'Ring someone up right in the browser. No app, no minutes, no bill at the end.' },
  { title: 'Video calls', text: 'See their face mid sentence. One tap to start, one tap to hang up.' },
  { title: 'Text messaging', text: 'Photos, files and long rambling messages. Everything stays in one place.' },
  { title: 'Quick signup', text: 'Pick a username and you are in. No phone number, no waiting around.' },
];

export default function Landing() {
  const navigate = useNavigate();

  return (
    <Wrapper>
      <Header>
        <HeaderLogo>
          <HeaderLogoImg src="/echoza-logo.svg" alt="" />
          Echoza
        </HeaderLogo>
      </Header>
      <Hero>
        <HeroContent>
          <TextCol>
            <Eyebrow>for the friends without phones</Eyebrow>
            <TitleWrap>
              <Title>Echoza</Title>
              <Underline viewBox="0 0 220 14" fill="none" aria-hidden="true">
                <path d="M2 9C36 3 74 12 112 7C150 2 186 3 218 8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </Underline>
            </TitleWrap>
            <Tagline>Friends, not phones</Tagline>
            <Blurb>
              Built by <span>Arnav</span> because his friends had internet, but not a phone.
            </Blurb>
            <Buttons>
              <Button size="lg" onClick={() => navigate('/signup')}>Start chatting</Button>
              <Button variant="secondary" size="lg" onClick={() => navigate('/login')}>Log in</Button>
            </Buttons>
            <MakerPill>
              <MakerImg src="/arnav.jpg" alt="Arnav" />
              <span>made by <MakerName>Arnav Jugessur</MakerName></span>
            </MakerPill>
          </TextCol>
          <PreviewCol>
            <PhoneCard>
              <CardHeader>
                <CardHeaderIcon><FiMenu /></CardHeaderIcon>
                <CardLogo>
                  <CardLogoImg src="/echoza-logo.svg" alt="" />
                  Echoza
                </CardLogo>
                <CardContact>
                  <Avatar username="Lilly" size={26} />
                  <div style={{ minWidth: 0, overflow: 'hidden' }}>
                    <CardContactName>Lilly</CardContactName>
                    <CardOnline>
                      <OnlineDot />
                      online
                    </CardOnline>
                  </div>
                </CardContact>
                <CardActions>
                  <FiPhone />
                  <FiVideo />
                </CardActions>
              </CardHeader>
              <ChatBody>
                <MessageRow>
                  <SenderLabel>Lilly</SenderLabel>
                  <Bubble $pigment="#2F4A7A">hey are we still on for tonight?</Bubble>
                  <Meta><TimeText>6:58 PM</TimeText></Meta>
                </MessageRow>
                <MessageRow $sent>
                  <Bubble $sent $pigment="#B3341C">yesss picking up maria on my bike at 7</Bubble>
                  <Meta><TimeText>7:02 PM</TimeText><ReadText>read</ReadText></Meta>
                </MessageRow>
                <MessageRow>
                  <Bubble $pigment="#2F4A7A">girl i&apos;ll be there by 7:30</Bubble>
                  <Meta><TimeText>7:03 PM</TimeText></Meta>
                </MessageRow>
                <MessageRow $sent>
                  <Bubble $sent $pigment="#B3341C">bring snacks!!</Bubble>
                  <Meta><TimeText>7:05 PM</TimeText><ReadText>read</ReadText></Meta>
                </MessageRow>
                <TypingRow>
                  <TypingBubble>
                    <TypingDot />
                    <TypingDot />
                    <TypingDot />
                  </TypingBubble>
                  <TypingText>Lilly is typing...</TypingText>
                </TypingRow>
              </ChatBody>
              <CardComposer>
                <ComposerInput>
                  <ComposerIcon><FiSmile /></ComposerIcon>
                  write something...
                </ComposerInput>
                <SendButton><FiSend /></SendButton>
              </CardComposer>
            </PhoneCard>
          </PreviewCol>
        </HeroContent>
      </Hero>
      <Features>
        <SectionKicker>what you get</SectionKicker>
        <FeaturesTitle>Call, text, and chat for free</FeaturesTitle>
        <FeaturesIntro>
          Echoza runs in your browser. No phone number, no download, no fees. Just a connection and someone to talk to.
        </FeaturesIntro>
        <FeatureList>
          {FEATURES.map((feature, index) => (
            <FeatureItem key={feature.title}>
              <FeatureNum>{String(index + 1).padStart(2, '0')}</FeatureNum>
              <FeatureTitle>{feature.title}</FeatureTitle>
              <FeatureDesc>{feature.text}</FeatureDesc>
            </FeatureItem>
          ))}
        </FeatureList>
      </Features>
      <About>
        <PhotoFrame>
          <Photo src="/arnav.jpg" alt="Arnav Jugessur" />
        </PhotoFrame>
        <AboutText>
          <AboutHeading>Hey, I&apos;m Arnav</AboutHeading>
          <AboutParagraph>
            I built Echoza so I could communicate to my friends who do not have access to a cellular communication device. This allowed them to contact each other even without a phone!
          </AboutParagraph>
          <AboutParagraph>
            Now you can enjoy the comfort of secure, fast and reliable communication with your friends, family or loved ones!
          </AboutParagraph>
          <Signature>Arnav</Signature>
        </AboutText>
      </About>
    </Wrapper>
  );
}

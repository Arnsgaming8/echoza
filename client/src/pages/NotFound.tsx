import styled from 'styled-components';
import { Link } from 'react-router-dom';

const Wrapper = styled.div`
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 24px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
`;

const Card = styled.div`
  max-width: 560px;
  width: 100%;
  padding: 44px 32px;
  background: ${({ theme }) => theme.colors.bg.card};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  box-shadow: ${({ theme }) => theme.shadow.lg};
`;

const Logo = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: ${({ theme }) => theme.font.display};
  font-size: 24px;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: 0.6px;
  margin-bottom: 28px;
`;

const Title = styled.h1`
  font-family: ${({ theme }) => theme.font.display};
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 44px;
  line-height: 1.05;
  margin-bottom: 14px;
  letter-spacing: 0.4px;

  @media (max-width: 480px) {
    font-size: 34px;
  }
`;

const Text = styled.p`
  font-family: ${({ theme }) => theme.font.family};
  font-weight: 500;
  font-size: 16px;
  line-height: 1.65;
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-bottom: 26px;
`;

const Badge = styled.div`
  display: inline-block;
  padding: 5px 12px;
  border-radius: ${({ theme }) => theme.radius.sm};
  font-family: ${({ theme }) => theme.font.family};
  font-weight: 600;
  font-size: 12px;
  letter-spacing: 1.4px;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  background: ${({ theme }) => theme.colors.bg.hover};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  margin-bottom: 24px;
`;

const HomeLink = styled(Link)`
  display: block;
  font-family: ${({ theme }) => theme.font.family};
  font-weight: 500;
  font-size: 15px;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  text-decoration: underline;
  text-underline-offset: 4px;
`;

export default function NotFound() {
  return (
    <Wrapper>
      <Card>
        <Logo>
          <img src="/echoza-logo.svg" alt="" width={24} height={24} />
          Echoza
        </Logo>
        <Title>This page wandered off</Title>
        <Text>
          The page you&rsquo;re looking for doesn&rsquo;t exist or was moved. No worries, your messages, calls, and account are all safe.
        </Text>
        <Badge>Error 404</Badge>
        <HomeLink to="/">Take me back to Echoza</HomeLink>
      </Card>
    </Wrapper>
  );
}

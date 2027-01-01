import LoginForm from './LoginForm';

// Read when the page is asked for, not when it is built: the same build serves one shop or many.
export const dynamic = 'force-dynamic';

export default function LoginPage() {
  return <LoginForm byName={process.env.APP_MODE?.trim() === 'saas'} />;
}

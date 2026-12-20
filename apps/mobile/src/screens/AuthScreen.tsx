import { AccountHelp } from '../components/AccountHelp';
import { Brand, SignalArt } from '../components/Brand';
import { ink } from '../theme';
import React, { useState } from 'react';
import {
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { googleSdk } from '../lib/google';
import { requestCode, signIn, signInWithGoogle, setPassword as savePassword } from '../lib/auth';

type Step = 'password' | 'otp' | 'setPassword';

interface Props {
  onAuthenticated: () => void;
  onBack: () => void;
}

export function AuthScreen({ onAuthenticated, onBack }: Props) {
  const [GoogleButton] = useState(() => googleSdk()?.GoogleSigninButton);
  const [step, setStep] = useState<Step>('otp');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [token, setToken] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (task: () => Promise<void>) => {
    setError(null);
    setLoading(true);
    try {
      await task();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const login = (credentials: { password: string } | { code: string }) => run(async () => {
    if (await signIn(email.trim().toLowerCase(), credentials)) onAuthenticated();
    else setStep('setPassword');
  });
  const signInWithPassword = () => login({ password });
  const verifyOtp = () => login({ code: token });
  const sendOtp = () => run(async () => {
    await requestCode(email.trim().toLowerCase());
    setOtpSent(true);
    setStep('otp');
  });
  const createPassword = () => run(async () => {
    if (newPassword.length < 8) throw new Error('Password must be at least 8 characters.');
    if (newPassword !== confirmPassword) throw new Error('Passwords do not match.');
    await savePassword(newPassword);
    onAuthenticated();
  });

  const creating = step === 'setPassword';
  const verifying = step === 'otp' && otpSent;
  const submit = creating ? createPassword : verifying ? verifyOtp : step === 'password' ? signInWithPassword : sendOtp;
  const action = creating ? 'Create password' : verifying ? 'Verify code' : step === 'password' ? 'Sign in' : 'Send sign-in code';
  const incomplete = creating ? !newPassword || !confirmPassword
    : !email.trim() || (step === 'password' ? !password : verifying && token.length !== 8);

  function switchMethod() {
    setStep(step === 'otp' && !otpSent ? 'password' : 'otp');
    setOtpSent(false);
    setPassword('');
    setToken('');
    setError(null);
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled">
          <Brand size={28} />
          <SignalArt />
          <Text accessibilityRole="header" style={styles.heading}>
            {creating ? 'Set a password' : verifying ? 'Check your email' : 'Sign in to your deck'}
          </Text>
          <Text style={styles.tagline}>
            {creating ? 'Use at least 8 characters. You can sign in with this password next time.'
              : verifying ? `Enter the code sent to ${email.trim()}.`
              : step === 'password' ? 'Use the account linked to your desktop license.'
              : 'We’ll send a sign-in code to your KDeck email.'}
          </Text>
          {!creating && !verifying && GoogleButton && (
            <>
              <GoogleButton size={GoogleButton.Size.Wide} color={GoogleButton.Color.Light}
                style={styles.google} disabled={loading}
                onPress={() => run(async () => {
                  if (await signInWithGoogle()) onAuthenticated();
                })} />
              <Text style={styles.divider}>or sign in by email</Text>
            </>
          )}
          {!creating && !verifying && (
            <AuthField label="Email" value={email} onChangeText={setEmail} editable={!loading}
              keyboardType="email-address" autoComplete="email" placeholder="you@example.com"/>
          )}
          {step === 'password' && (
            <AuthField label="Password" value={password} onChangeText={setPassword} editable={!loading}
              secureTextEntry autoComplete="password"/>
          )}
          {verifying && (
            <AuthField label="8-digit sign-in code" value={token} onChangeText={setToken} editable={!loading}
              style={styles.otpInput} keyboardType="number-pad" autoComplete="one-time-code" maxLength={8} autoFocus />
          )}
          {creating && <>
            <AuthField label="New password" value={newPassword} onChangeText={setNewPassword}
              editable={!loading} secureTextEntry autoComplete="new-password" />
            <AuthField label="Confirm password" value={confirmPassword} onChangeText={setConfirmPassword}
              editable={!loading} secureTextEntry autoComplete="new-password" />
          </>}
          {error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={action}
            accessibilityState={{busy: loading, disabled: loading || incomplete}}
            style={[styles.button, (loading || incomplete) && styles.buttonDisabled]}
            onPress={submit} disabled={loading || incomplete} activeOpacity={0.8}>
            {loading ? <ActivityIndicator color={ink.text}/> : <Text style={styles.buttonText}>{action}</Text>}
          </TouchableOpacity>
          {!creating && <TouchableOpacity accessibilityRole="button" disabled={loading} style={styles.backLink} onPress={switchMethod}>
            <Text style={styles.backLinkText}>
              {verifying ? 'Use a different email' : step === 'password' ? 'Use a sign-in code' : 'Use password instead'}
            </Text>
          </TouchableOpacity>}
          <TouchableOpacity accessibilityRole="button" disabled={loading} style={styles.backLink} onPress={onBack}>
            <Text style={styles.backLinkText}>Back to start</Text>
          </TouchableOpacity>
          <AccountHelp />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function AuthField({label, style, ...props}: React.ComponentProps<typeof TextInput> & {label: string}) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} style={[styles.input, style]} autoCorrect={false}
        autoCapitalize="none" placeholderTextColor={ink.muted} {...props}/>
    </>
  );
}

const styles = StyleSheet.create({
  google: { alignSelf: 'center', width: '100%', height: 48 },
  divider: { color: ink.muted, textAlign: 'center', marginVertical: 16, fontSize: 14 },
  label: { color: ink.body, fontSize: 14, fontWeight: '600', marginBottom: 6 },
  container: { flex: 1, backgroundColor: ink.canvas },
  inner: { flexGrow: 1, justifyContent: 'center', padding: 24, width: '100%', maxWidth: 480, alignSelf: 'center' },
  heading: { color: ink.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.75, marginVertical: 12 },
  tagline: { color: ink.body, fontSize: 16, marginBottom: 24, lineHeight: 24 },
  input: {
    backgroundColor: ink.panel,
    borderWidth:       1,
    borderColor:       ink.field,
    borderRadius:      10,
    paddingHorizontal: 14,
    paddingVertical:   12,
    color: ink.text,
    fontSize:          15,
    marginBottom:      12,
  },
  otpInput:      { textAlign: 'center', fontSize: 24, letterSpacing: 8, fontWeight: '700' },
  error:         { color: ink.danger, fontSize: 13, marginBottom: 10, textAlign: 'center' },
  button: {
    backgroundColor: ink.violet,
    borderRadius:    10,
    paddingVertical: 14,
    alignItems:      'center',
    marginTop:       4,
  },
  buttonDisabled: { backgroundColor: ink.line },
  buttonText:     { color: ink.text, fontSize: 15, fontWeight: '700' },
  backLink:       { minHeight: 48, justifyContent: 'center', marginTop: 8, alignItems: 'center' },
  backLinkText:   { color: ink.lavender, fontSize: 15, fontWeight: '600' },
});

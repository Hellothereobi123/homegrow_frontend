import { useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

import { COLORS, MONO_FONT } from "@/constants/hydro-colors";
import { authErrorMessage, supabase } from "@/lib/supabase";

// Sign in, or create an account, with Supabase Auth (email + password). The app learns about a
// new session through supabase.auth.onAuthStateChange, so this screen has no callback.
//
// The username is what the Pi tags its rows with (SUPABASE_USERNAME in the Pi's .env), so a
// new account sees a Pi's data when its username matches.

type Mode = "signin" | "signup";

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,32}$/;
const MIN_PASSWORD_LENGTH = 6; // Supabase's default minimum

export default function LoginScreen() {
  const [mode, setMode] = useState<Mode>("signin");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  const signingUp = mode === "signup";

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
    setPassword("");
    setConfirm("");
  }

  // Checked here so the user gets a clear message before anything is sent
  function validate(): string | null {
    if (signingUp && !USERNAME_PATTERN.test(username.trim())) {
      return "Username: 3–32 letters, numbers, dots, dashes or underscores";
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return "Enter a valid email address";
    if (signingUp && password.length < MIN_PASSWORD_LENGTH) return `Password: at least ${MIN_PASSWORD_LENGTH} characters`;
    if (!signingUp && password.length === 0) return "Enter your password";
    if (signingUp && password !== confirm) return "Passwords don't match";
    return null;
  }

  async function submit() {
    if (busy) return;
    const invalid = validate();
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (signingUp) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { username: username.trim() } },
        });
        if (signUpError) throw signUpError;
        // With email confirmation on in Supabase, there's no session until the link is clicked
        if (!data.session) {
          switchMode("signin");
          setNotice("Account created. Check your email to confirm it, then sign in.");
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (signInError) throw signInError;
      }
    } catch (err: any) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.title}>HydroOS</Text>
          <Text style={styles.subtitle}>{signingUp ? "Create an account" : "Sign in to continue"}</Text>

          {signingUp && (
            <>
              <Text style={styles.fieldLabel}>Username</Text>
              <TextInput
                value={username}
                onChangeText={(t) => { setUsername(t); setError(null); }}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username-new"
                returnKeyType="next"
                onSubmitEditing={() => emailRef.current?.focus()}
                placeholder="username"
                placeholderTextColor={COLORS.mutedForeground}
                style={styles.input}
              />
              <Text style={styles.hint}>Must match the username your Pi uploads readings under</Text>
            </>
          )}

          <Text style={styles.fieldLabel}>Email</Text>
          <TextInput
            ref={emailRef}
            value={email}
            onChangeText={(t) => { setEmail(t); setError(null); }}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            inputMode="email"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            placeholder="you@example.com"
            placeholderTextColor={COLORS.mutedForeground}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Password</Text>
          <TextInput
            ref={passwordRef}
            value={password}
            onChangeText={(t) => { setPassword(t); setError(null); }}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={signingUp ? "password-new" : "password"}
            returnKeyType={signingUp ? "next" : "go"}
            onSubmitEditing={() => (signingUp ? confirmRef.current?.focus() : submit())}
            placeholder="password"
            placeholderTextColor={COLORS.mutedForeground}
            style={styles.input}
          />

          {signingUp && (
            <>
              <Text style={styles.fieldLabel}>Confirm password</Text>
              <TextInput
                ref={confirmRef}
                value={confirm}
                onChangeText={(t) => { setConfirm(t); setError(null); }}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password-new"
                returnKeyType="go"
                onSubmitEditing={submit}
                placeholder="password again"
                placeholderTextColor={COLORS.mutedForeground}
                style={styles.input}
              />
            </>
          )}

          {error && <Text style={styles.error}>{error}</Text>}
          {notice && <Text style={styles.notice}>{notice}</Text>}

          <TouchableOpacity onPress={submit} disabled={busy} style={[styles.button, busy && { opacity: 0.6 }]}>
            {busy ? (
              <ActivityIndicator color={COLORS.primaryForeground} />
            ) : (
              <Text style={styles.buttonText}>{signingUp ? "Create account" : "Sign in"}</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity onPress={() => switchMode(signingUp ? "signin" : "signup")} disabled={busy} style={styles.switch}>
            <Text style={styles.switchText}>
              {signingUp ? "Already have an account? Sign in" : "No account? Create one"}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  scroll: { flexGrow: 1, justifyContent: "center", padding: 24 },
  card: { borderRadius: 4, padding: 20, borderWidth: 1, backgroundColor: COLORS.card, borderColor: COLORS.border },
  title: { fontSize: 22, fontWeight: "300", letterSpacing: 2, color: COLORS.primary, fontFamily: MONO_FONT, marginBottom: 4 },
  subtitle: { fontSize: 11, color: COLORS.mutedForeground, fontFamily: MONO_FONT },
  fieldLabel: { fontSize: 9, letterSpacing: 1, textTransform: "uppercase", color: COLORS.mutedForeground, fontFamily: MONO_FONT, marginTop: 10, marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: 3, paddingHorizontal: 10, paddingVertical: 10, fontSize: 14, fontFamily: MONO_FONT, color: COLORS.foreground, borderColor: COLORS.border },
  hint: { fontSize: 9, color: COLORS.mutedForeground, fontFamily: MONO_FONT, marginTop: 4 },
  error: { fontSize: 11, color: COLORS.danger, fontFamily: MONO_FONT, marginTop: 10 },
  notice: { fontSize: 11, color: COLORS.primary, fontFamily: MONO_FONT, marginTop: 10 },
  button: { alignItems: "center", justifyContent: "center", minHeight: 40, marginTop: 18, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 3, backgroundColor: COLORS.primary },
  buttonText: { fontSize: 11, fontWeight: "600", letterSpacing: 1, textTransform: "uppercase", color: COLORS.primaryForeground, fontFamily: MONO_FONT },
  switch: { alignItems: "center", marginTop: 14, padding: 6 },
  switchText: { fontSize: 11, color: COLORS.primary, fontFamily: MONO_FONT },
});

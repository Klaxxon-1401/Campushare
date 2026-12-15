import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, borders } from '../theme';
import { Button, Input } from './ui';
import {
  defaultApiBaseUrl,
  getApiBaseUrl,
  loadApiBaseUrl,
  normalizeBaseUrl,
  resetApiBaseUrl,
  saveApiBaseUrl,
} from '../services/serverConfig';

interface ServerSettingsProps {
  visible: boolean;
  onClose: () => void;
}

type TestState =
  | { kind: 'idle' }
  | { kind: 'testing' }
  | { kind: 'ok' }
  | { kind: 'fail'; message: string };

/**
 * Lets the user point the app at a different API server address at runtime
 * (e.g. when the laptop's Wi-Fi IP changes) without rebuilding the APK.
 */
export const ServerSettings: React.FC<ServerSettingsProps> = ({ visible, onClose }) => {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState<TestState>({ kind: 'idle' });

  useEffect(() => {
    if (!visible) return;
    setTest({ kind: 'idle' });
    (async () => {
      const current = await loadApiBaseUrl();
      setValue(getApiBaseUrl() || current);
    })();
  }, [visible]);

  const testConnection = async () => {
    const url = normalizeBaseUrl(value);
    // Health endpoint lives at the server root, not under /v1.
    const healthUrl = `${url.replace(/\/v1$/i, '')}/health`;
    setTest({ kind: 'testing' });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(healthUrl, { signal: controller.signal });
      if (!response.ok) {
        setTest({ kind: 'fail', message: `Server responded (${response.status})` });
      } else {
        setTest({ kind: 'ok' });
      }
    } catch {
      setTest({ kind: 'fail', message: 'Could not reach that address' });
    } finally {
      clearTimeout(timer);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      // Make sure the server URL is persisted then close.
      await saveApiBaseUrl(value);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const restoreDefault = async () => {
    const next = await resetApiBaseUrl();
    setValue(next);
    setTest({ kind: 'idle' });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.headingRow}>
            <Text style={styles.title}>Server Settings</Text>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Feather name="x" size={20} color={colors.neutral.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.hint}>
            API server address. Change this if your server's IP or port changed, then save and try
            again.
          </Text>

          <Input
            label="API base URL"
            value={value}
            onChangeText={(text) => {
              setValue(text);
              setTest({ kind: 'idle' });
            }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder={defaultApiBaseUrl}
          />

          {test.kind === 'ok' ? (
            <View style={styles.statusRow}>
              <Feather name="check-circle" size={14} color={colors.state.success} />
              <Text style={[styles.statusText, { color: colors.state.success }]}>
                Connected — server is reachable.
              </Text>
            </View>
          ) : null}
          {test.kind === 'fail' ? (
            <View style={styles.statusRow}>
              <Feather name="alert-circle" size={14} color={colors.state.error} />
              <Text style={[styles.statusText, { color: colors.state.error }]}>
                {test.message}
              </Text>
            </View>
          ) : null}

          <View style={styles.testRow}>
            <TouchableOpacity
              style={styles.testButton}
              onPress={testConnection}
              disabled={test.kind === 'testing'}
            >
              {test.kind === 'testing' ? (
                <ActivityIndicator size="small" color={colors.primary.main} />
              ) : (
                <Text style={styles.testButtonText}>Test connection</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={styles.resetLink} onPress={restoreDefault}>
              <Text style={styles.resetText}>Restore default</Text>
            </TouchableOpacity>
          </View>

          <Button title="Save" onPress={save} loading={saving} />
          <Text style={styles.defaultNote}>
            Build default: {defaultApiBaseUrl}
          </Text>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    paddingHorizontal: spacing[4],
  },
  card: {
    backgroundColor: colors.neutral.surface,
    borderRadius: borders.radius.lg,
    padding: spacing[5],
    borderWidth: borders.width.thin,
    borderColor: colors.neutral.border,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing[2],
  },
  title: {
    fontFamily: typography.fonts.bodyBold,
    fontSize: typography.sizes.h3,
    color: colors.neutral.textPrimary,
  },
  hint: {
    fontFamily: typography.fonts.body,
    fontSize: typography.sizes.small,
    color: colors.neutral.textSecondary,
    marginBottom: spacing[4],
    lineHeight: typography.sizes.small * typography.lineHeights.normal,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    marginBottom: spacing[3],
  },
  statusText: {
    fontFamily: typography.fonts.body,
    fontSize: typography.sizes.small,
    flex: 1,
  },
  testRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing[4],
  },
  testButton: {
    paddingVertical: spacing[1],
    minHeight: 24,
    justifyContent: 'center',
  },
  testButtonText: {
    fontFamily: typography.fonts.bodyBold,
    fontSize: typography.sizes.body,
    color: colors.primary.main,
  },
  resetLink: {
    paddingVertical: spacing[1],
  },
  resetText: {
    fontFamily: typography.fonts.body,
    fontSize: typography.sizes.body,
    color: colors.neutral.textSecondary,
  },
  defaultNote: {
    fontFamily: typography.fonts.body,
    fontSize: typography.sizes.caption,
    color: colors.neutral.textMuted,
    marginTop: spacing[3],
    textAlign: 'center',
  },
});

import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, FlatList, Image, KeyboardAvoidingView, Modal, Platform,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DeckResult, indexDeck, searchDeck } from '../lib/deckSearch';
import { ink } from '../theme';
import { ControlIcon } from './Brand';

type Props = Parameters<typeof indexDeck>[0] & {
  connected: boolean;
  loadingId: string | null;
  onOpen: () => void;
  onSelect: (result: DeckResult) => void;
};

const sourceIcons = { 'AI Tools': 'ai', Apps: 'apps', Media: 'media', Shortcuts: 'keyboard' } as const;

function ResultIcon({ result }: { result: DeckResult }) {
  const { target, source } = result;
  const custom = target.kind === 'tile' ? target.tile.customIcon : undefined;
  const data = target.kind === 'media' ? target.session.iconBase64
    : target.kind === 'tile' ? target.tile.iconBase64 : null;
  const uri = custom?.kind === 'image' ? custom.uri : data ? 'data:image/png;base64,' + data : null;
  return (
    <View style={styles.icon}>
      {custom && custom.kind !== 'image' ? <Text style={styles.glyph}>{custom.value}</Text>
        : uri ? <Image source={{ uri }} style={styles.image} />
        : <ControlIcon name={sourceIcons[source]} color={ink.lavender} />}
    </View>
  );
}

function SearchResults({ tiles, sessions, context, labels, connected, loadingId, onSelect }: Props) {
  const [query, setQuery] = useState('');
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const list = useRef<FlatList<DeckResult>>(null);
  const index = useMemo(() => indexDeck({ tiles, sessions, context, labels }), [tiles, sessions, context, labels]);
  const results = useMemo(() => searchDeck(index, query), [index, query]);

  const updateQuery = (next: string) => {
    setQuery(next);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  };

  return (
    <>
      <View style={styles.searchBox}>
        <ControlIcon name="search" color={ink.lavender} size={20} />
        <TextInput
          ref={input} autoFocus value={query} onChangeText={updateQuery}
          placeholder="Search your deck" placeholderTextColor={ink.muted}
          accessibilityLabel="Search your deck" accessibilityRole="search"
          style={styles.input} selectionColor={ink.lavender}
          autoCorrect={false} autoCapitalize="none" spellCheck={false}
          returnKeyType="search" maxLength={120}
        />
        {!!query && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear search"
            style={styles.clear} onPress={() => { updateQuery(''); input.current?.focus(); }}>
            <ControlIcon name="close" size={18} color={ink.body} />
          </TouchableOpacity>
        )}
      </View>
      <Text style={styles.summary} accessibilityLiveRegion="polite">
        {!connected ? 'Reconnect to use your deck.' : !query.trim() ? 'All controls'
          : results.length === 1 ? '1 result' : results.length + ' results'}
      </Text>
      <FlatList
        ref={list}
        data={results}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        keyExtractor={result => result.key}
        contentContainerStyle={styles.results}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{!tiles ? 'Loading deck…' : query.trim() ? 'No matches' : 'Your deck is empty'}</Text>
            {tiles && !!query.trim() && <Text style={styles.hint}>Try a shorter name or a different word.</Text>}
          </View>
        }
        renderItem={({ item }) => {
          const media = item.target.kind === 'media';
          const busy = item.target.kind === 'tile' && item.target.tile.id === loadingId;
          const disabled = !connected || busy;
          return (
            <TouchableOpacity style={styles.row} accessibilityRole="button"
              accessibilityHint={media ? 'Opens this source in the mixer' : 'Runs this control on your desktop'}
              accessibilityState={{ disabled, busy }} disabled={disabled} onPress={() => onSelect(item)}>
              <ResultIcon result={item} />
              <View style={styles.copy}>
                <Text style={styles.label} numberOfLines={2}>{item.label}</Text>
                <Text style={styles.hint} numberOfLines={2}>
                  <Text style={styles.source}>{item.source}</Text> · {item.detail}
                </Text>
              </View>
              {busy ? <ActivityIndicator color={ink.lavender} />
                : <ControlIcon name={media ? 'right' : 'play'} size={18} color={ink.body} />}
            </TouchableOpacity>
          );
        }}
      />
    </>
  );
}

export function DeckSearch(props: Props) {
  const [visible, setVisible] = useState(false);
  const pending = useRef<DeckResult | null>(null);

  const select = (result: DeckResult) => {
    setVisible(false);
    // On iOS, wait for dismissal before presenting a confirmation or credit sheet.
    if (Platform.OS === 'ios') pending.current = result;
    else props.onSelect(result);
  };

  return (
    <>
      <TouchableOpacity style={styles.trigger} accessibilityRole="button"
        accessibilityLabel="Search deck" onPress={() => { props.onOpen(); setVisible(true); }}>
        <ControlIcon name="search" />
      </TouchableOpacity>
      <Modal visible={visible} animationType="none" onRequestClose={() => setVisible(false)}
        onDismiss={() => {
          if (pending.current) props.onSelect(pending.current);
          pending.current = null;
        }}>
        <SafeAreaView style={styles.container}>
          <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>Search</Text>
              <TouchableOpacity accessibilityRole="button" style={styles.cancel} onPress={() => setVisible(false)}>
                <Text style={styles.cancelLabel}>Cancel</Text>
              </TouchableOpacity>
            </View>
            {visible && <SearchResults {...props} onSelect={select} />}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  container: { flex: 1, backgroundColor: ink.canvas },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 6 },
  title: { color: ink.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.6 },
  cancel: { minHeight: 44, justifyContent: 'center' },
  cancelLabel: { fontSize: 16, fontWeight: '600', color: ink.lavender },
  searchBox: { marginHorizontal: 16, minHeight: 50, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, borderColor: ink.lavender, borderWidth: 1, borderRadius: 14, backgroundColor: ink.panel },
  input: { flex: 1, minHeight: 48, color: ink.text, fontSize: 17, paddingHorizontal: 10 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  summary: { color: ink.muted, fontSize: 13, fontWeight: '600', marginHorizontal: 16, marginTop: 18, marginBottom: 4 },
  results: { paddingHorizontal: 16, paddingBottom: 16 },
  row: { minHeight: 74, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: ink.line },
  icon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: ink.key, borderRadius: 12 },
  glyph: { color: ink.text, fontSize: 22 },
  image: { width: 32, height: 32, resizeMode: 'contain' },
  copy: { flex: 1, gap: 4 },
  label: { fontSize: 16, color: ink.text, fontWeight: '700' },
  source: { color: ink.lavender, fontWeight: '600' },
  hint: { fontSize: 14, color: ink.body },
  empty: { alignItems: 'center', paddingVertical: 36, gap: 6 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: ink.text },
});

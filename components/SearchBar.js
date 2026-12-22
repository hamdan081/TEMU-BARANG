import React, { memo, useState } from 'react';
import { View, TextInput, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../theme';

function SearchBar({
  value,
  onChangeText,
  onSubmitEditing,
  placeholder = 'Cari barang, kategori, atau lokasi',
  style,
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.root, focused && styles.rootFocused, style]}>
      <Ionicons
        name="search-outline"
        size={20}
        color={focused ? theme.colors.primary : theme.colors.textSubtle}
      />
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={onSubmitEditing}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.textSubtle}
        accessibilityLabel="Cari barang berdasarkan nama, kategori, atau lokasi"
        autoCorrect={false}
        returnKeyType="search"
      />
      {Boolean(value) && (
        <Pressable
          onPress={() => onChangeText?.('')}
          accessibilityRole="button"
          accessibilityLabel="Hapus kata pencarian"
          hitSlop={8}
          style={styles.clearBtn}
        >
          <Ionicons name="close-circle" size={19} color={theme.colors.textSubtle} />
        </Pressable>
      )}
    </View>
  );
}

export default memo(SearchBar);

const styles = StyleSheet.create({
  root: {
    minHeight: theme.size.input,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingLeft: 15,
    paddingRight: 10,
    marginTop: 14,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    ...theme.shadow.sm,
  },
  rootFocused: {
    borderColor: theme.colors.primary,
  },
  input: {
    flex: 1,
    color: theme.colors.text,
    fontSize: 15,
    minHeight: 48,
    paddingVertical: 8,
  },
  clearBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

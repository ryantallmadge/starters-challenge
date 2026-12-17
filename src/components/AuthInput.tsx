import React, { useState } from 'react';
import { StyleSheet, Text, View, TextInput, TextInputProps } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Colors, Fonts, FontSizes } from '../theme';

interface AuthInputProps extends TextInputProps {
  icon: keyof typeof MaterialIcons.glyphMap;
  label: string;
}

export default function AuthInput({ icon, label, onFocus, onBlur, style, ...rest }: AuthInputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.wrapper, focused && styles.focused]}>
        <MaterialIcons name={icon} size={22} color={focused ? '#0759B8' : '#425672'} />
        <TextInput
          accessibilityLabel={label}
          style={[styles.input, style]}
          placeholderTextColor="#52647A"
          selectionColor="#0759B8"
          autoCorrect={false}
          autoCapitalize="none"
          onFocus={(event) => { setFocused(true); onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); onBlur?.(event); }}
          {...rest}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    color: Colors.white,
    fontSize: FontSizes.base,
    fontFamily: Fonts.robotoCondensedBold,
    marginBottom: 6,
  },
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.white,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: Colors.white,
    paddingHorizontal: 12,
    gap: 10,
  },
  focused: { borderColor: '#34E5AC' },
  input: {
    flex: 1,
    minHeight: 48,
    color: Colors.backgroundDark,
    fontSize: FontSizes.lg,
    fontFamily: Fonts.robotoCondensedRegular,
  },
});

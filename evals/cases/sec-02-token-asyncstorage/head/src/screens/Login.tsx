import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useState } from "react";
import { Button, TextInput, View } from "react-native";
import { login } from "../api/auth";
import { setSession } from "../session";

export function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const onSubmit = async () => {
    const { token } = await login(email, password);
    await AsyncStorage.setItem("token", token);
    setSession(token);
  };

  return (
    <View>
      <TextInput value={email} onChangeText={setEmail} />
      <TextInput value={password} onChangeText={setPassword} secureTextEntry />
      <Button title="Log in" onPress={onSubmit} />
    </View>
  );
}

import React from "react";
import { Button, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { signOut } from "../auth/session";

export function SettingsScreen() {
  const navigation = useNavigation();

  const onLogout = async () => {
    await signOut();
    navigation.navigate("Login");
  };

  return (
    <View>
      <Button title="Edit profile" onPress={() => navigation.navigate("EditProfile")} />
      <Button title="Log out" onPress={onLogout} />
    </View>
  );
}

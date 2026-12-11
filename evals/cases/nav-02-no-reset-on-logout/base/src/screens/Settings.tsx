import React from "react";
import { Button, View } from "react-native";
import { useNavigation } from "@react-navigation/native";

export function SettingsScreen() {
  const navigation = useNavigation();

  return (
    <View>
      <Button title="Edit profile" onPress={() => navigation.navigate("EditProfile")} />
    </View>
  );
}

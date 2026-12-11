import React, { useState } from "react";
import { Button, TextInput, View } from "react-native";
import { saveDraft } from "../storage/drafts";

export function NoteEditor({ onClose }: { onClose: () => void }) {
  const [note, setNote] = useState("");

  return (
    <View>
      <TextInput value={note} onChangeText={setNote} multiline />
      <Button title="Close" onPress={onClose} />
    </View>
  );
}

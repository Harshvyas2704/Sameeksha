import { useEffect, useState } from "react";
import { getUser } from "../api/users";

export function useUserName(id: string): string {
  const [name, setName] = useState("");

  useEffect(() => {
    const load = async () => {
      const user = getUser(id);
      setName(user.name);
    };
    load().catch(() => setName(""));
  }, [id]);

  return name;
}

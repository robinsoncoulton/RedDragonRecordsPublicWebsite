import React from "react";
import styled from "styled-components";
import Page from "../../../Components/Page";
import { designTokens } from "../../../DesignSystem";
import { useTheme } from "../../../Utils/Theme";
import { Client, clients } from "../../../Api/portal";
import { FormStatus, TextInput } from "../../Join/styles";
import { Shell } from "../../Login/styles";
import { ActionButton, IndexList, PageHeading, Sweep, byName, newestFirst, useListTools, useSweep } from "../IndexList";

type ClientSort = "az" | "za" | "updated" | "newest";
const SORTS: { key: ClientSort; label: string }[] = [
  { key: "az", label: "Name A–Z" },
  { key: "za", label: "Name Z–A" },
  { key: "updated", label: "Recently updated" },
  { key: "newest", label: "Newest first" },
];
const COMPARE: Record<ClientSort, (a: Client, b: Client) => number> = {
  az: (a, b) => byName(a.displayName, b.displayName),
  za: (a, b) => byName(b.displayName, a.displayName),
  updated: (a, b) => newestFirst(a.updatedAt, b.updatedAt),
  newest: (a, b) => newestFirst(a.createdAt, b.createdAt),
};

const NewClient = styled.form`
  display: flex;
  gap: ${designTokens.spacing.sm};
  align-items: center;
  flex: 0 1 26rem;

  input {
    flex: 1;
    min-width: 0;
  }
`;

const Clients: React.FC = () => {
  const { theme } = useTheme();
  const { go, sweepProps } = useSweep();
  const [list, setList] = React.useState<Client[] | null>(null);
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const { query, sort, matches, tools } = useListTools<ClientSort>("rdr-sort:clients", SORTS, "Search clients by name or email");

  React.useEffect(() => {
    clients.list().then(setList, (e: Error) => setError(e.message));
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await clients.create(name.trim());
      go(`/portal/clients/${created.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Page>
      <Shell theme={theme} $wide style={{ overflowX: "clip", maxWidth: "960px" }}>
        <Sweep {...sweepProps}>
          <PageHeading title="Clients" summary={list?.length ? `${list.length} ${list.length === 1 ? "client" : "clients"}` : undefined}>
          <NewClient onSubmit={create}>
            <TextInput
              theme={theme}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="New client (artist, band or company)"
              aria-label="New client name"
              required
            />
            <ActionButton theme={theme} $solid type="submit" disabled={busy || !name.trim()}>
              Add client
            </ActionButton>
          </NewClient>
          </PageHeading>
          {error ? (
            <FormStatus theme={theme} $tone="error">
              {error}
            </FormStatus>
          ) : null}
          {list?.length ? tools : null}
          <IndexList
            items={
              list &&
              list
                .filter((c) => matches(c.displayName, c.name, c.contactEmail))
                .sort(COMPARE[sort])
                .map((c) => ({
                  id: c.id,
                  title: c.displayName,
                  meta: c.contactEmail ?? undefined,
                  aside: `Since ${new Date(c.createdAt).toLocaleDateString(undefined, { month: "short", year: "numeric" })}`,
                }))
            }
            tiles
            empty={query ? `No clients match “${query}”.` : "No clients yet. Add one above."}
            onOpen={(item) => go(`/portal/clients/${item.id}`)}
          />
        </Sweep>
      </Shell>
    </Page>
  );
};

export default Clients;

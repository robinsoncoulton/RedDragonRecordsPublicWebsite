import React from "react";
import Page from "../../../Components/Page";
import { useTheme } from "../../../Utils/Theme";
import { FormStatus } from "../../Join/styles";
import { Shell } from "../../Login/styles";
import { PageHeading, Sweep, useSweep } from "../IndexList";
import { ClientFiles, useClientFiles } from "./ClientFiles";

/** A client's home: everything shared with them, in the sections staff see on the client's page. */
const MyFiles: React.FC = () => {
  const { theme } = useTheme();
  const { go, sweepProps } = useSweep();
  const files = useClientFiles();
  return (
    <Page>
      <Shell theme={theme} $wide style={{ overflowX: "clip", maxWidth: "960px" }}>
        <Sweep {...sweepProps}>
          <PageHeading title="My Files" summary={files.counts.join(" · ") || undefined} />
          {files.error ? (
            <FormStatus theme={theme} $tone="error">
              {files.error}
            </FormStatus>
          ) : null}
          <ClientFiles files={files} go={go} backState={{ backTo: "/portal/files", backLabel: "My Files" }} sortKey="rdr-sort:files" whose="" />
        </Sweep>
      </Shell>
    </Page>
  );
};

export default MyFiles;

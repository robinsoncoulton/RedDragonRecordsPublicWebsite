import React from "react";
import Layout from "../Layout";

interface PageProps {
  children?: React.ReactNode;
  /** A workspace: fills the screen, however wide it is, with nothing faded out at the bottom. */
  wide?: boolean;
}

const Page: React.FC<PageProps> = ({ children, wide }) => {
  return <Layout wide={wide}>{children}</Layout>;
};

export default Page;

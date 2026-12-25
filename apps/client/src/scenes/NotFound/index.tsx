import { ScreenMessage } from "../../components/ScreenMessage";
import { LinkButton } from "../../ui";

export default function NotFound() {
  return (
    <ScreenMessage
      title="There is no page here"
      action={
        <LinkButton to="/" variant="primary">
          Go to your home page
        </LinkButton>
      }>
      The address may have a typing error, or the page has moved.
    </ScreenMessage>
  );
}

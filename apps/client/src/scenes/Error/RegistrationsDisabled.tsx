import { ScreenMessage } from "../../components/ScreenMessage";
import { LinkButton } from "../../ui";

export default function RegistrationsDisabled() {
  return (
    <ScreenMessage
      title="This server does not take new accounts"
      action={<LinkButton to="/login">Back to the login</LinkButton>}>
      An administrator can allow registrations in the settings.
    </ScreenMessage>
  );
}

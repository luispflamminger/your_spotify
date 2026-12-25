import { ScreenMessage } from "../../components/ScreenMessage";
import { getApiEndpoint } from "../../services/tools";

export default function ApiEndpointSetToFrontend() {
  return (
    <ScreenMessage title="The API endpoint is not set up correctly">
      <p>
        The server should have received this request, but the web client did.
        Usually, the variable <code>API_ENDPOINT</code> has the address of the
        client instead of the server.
      </p>
      <p>
        It is now <code>{getApiEndpoint()}</code>
      </p>
    </ScreenMessage>
  );
}

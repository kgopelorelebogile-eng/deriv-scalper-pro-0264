import { Route, Switch, Redirect } from "wouter";
import { Provider } from "./components/provider";
import { AgentFeedback, RunableBadge } from "@runablehq/website-runtime";
import { Dashboard, Login, Callback } from "./pages/terminal";

export default function App() {
  return (
    <Provider>
      <Switch>
        <Route path="/login" component={Login} />
        <Route path="/callback" component={Callback} />
        <Route path="/dashboard">
          <Dashboard />
        </Route>
        <Route path="/dashboard/:section">
          <Dashboard />
        </Route>
        <Route path="/preview">
          <Dashboard preview />
        </Route>
        <Route path="/preview/:section">
          <Dashboard preview />
        </Route>
        <Route path="/">
          <Redirect to="/preview" />
        </Route>
        <Route>
          <Redirect to="/dashboard" />
        </Route>
      </Switch>
      {import.meta.env.DEV && <AgentFeedback />}
      <RunableBadge />
    </Provider>
  );
}

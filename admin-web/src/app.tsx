import { QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { Redirect, Route, Router, Switch } from 'wouter';

import { createQueryClient } from './api/query-client';
import { NotFound } from './components/ui';
import { operatorKey } from './features/auth/api';
import { Layout } from './features/auth/layout';
import { LoginPage } from './features/auth/login-page';
import { CampaignPage, NewCampaignPage } from './features/campaigns/campaign-page';
import { CampaignsPage } from './features/campaigns/campaigns-page';
import { ChallengePage, NewChallengePage } from './features/challenges/challenge-page';
import { ChallengesPage } from './features/challenges/challenges-page';
import { HoldsPage } from './features/holds/holds-page';
import { PartnersPage } from './features/partners/partners-page';
import { ReportPage } from './features/report/report-page';
import { UserPage } from './features/users/user-page';
import { UsersPage } from './features/users/users-page';
import { leaveTo } from './navigation';

export function App() {
  const [ended, setEnded] = useState(false);
  const [client] = useState(() => {
    const created = createQueryClient((reason) => {
      // Someone who just opened a link was not signed in, so nothing expired.
      const wasSignedIn = created.getQueryData(operatorKey) !== undefined;
      endSession(reason === 'expired' && !wasSignedIn ? '' : `?notice=${reason}`);
    });
    const endSession = (query: string) => {
      setEnded(true); // take the data off the screen, even if the next page is slow
      created.clear();
      leaveTo(`/admin/login${query}`);
    };
    return Object.assign(created, { endSession });
  });

  if (ended) return null;
  return (
    <QueryClientProvider client={client}>
      <Router base="/admin">
        <Switch>
          <Route path="/login" component={LoginPage} />
          <Route>
            <Layout onSignedOut={() => client.endSession('')}>
              <Switch>
                <Route path="/">
                  <Redirect to="/campaigns" replace />
                </Route>
                <Route path="/campaigns" component={CampaignsPage} />
                <Route path="/campaigns/new" component={NewCampaignPage} />
                <Route path="/campaigns/:id">{({ id }) => <CampaignPage key={id} id={id} />}</Route>
                <Route path="/partners" component={PartnersPage} />
                <Route path="/challenges" component={ChallengesPage} />
                <Route path="/challenges/new" component={NewChallengePage} />
                <Route path="/challenges/:id">{({ id }) => <ChallengePage key={id} id={id} />}</Route>
                <Route path="/holds" component={HoldsPage} />
                <Route path="/users" component={UsersPage} />
                <Route path="/users/:id">{({ id }) => <UserPage key={id} id={id} />}</Route>
                <Route path="/analytics" component={ReportPage} />
                <Route component={NotFound} />
              </Switch>
            </Layout>
          </Route>
        </Switch>
      </Router>
    </QueryClientProvider>
  );
}

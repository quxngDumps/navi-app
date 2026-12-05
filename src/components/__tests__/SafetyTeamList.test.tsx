import { render } from '@testing-library/react-native';

import { setTestProductVariant } from '@/config/variant';
import { initI18n } from '@/i18n';

import { SafetyTeamList } from '../SafetyTeamList';

jest.mock('../DemoBanner', () => ({ DemoBanner: () => null }));

beforeAll(() => initI18n('en'));
beforeEach(() => setTestProductVariant('safety'));
afterEach(() => setTestProductVariant(null));

describe('SafetyTeamList header', () => {
  it('says there are no alerts when nobody anywhere needs a supervisor', async () => {
    const view = await render(<SafetyTeamList devices={[]} reports={[]} onSelect={jest.fn()} />);
    expect(view.getByText('No alerts')).toBeTruthy();
  });

  it('never says all clear while another team has an unaccepted incident', async () => {
    const view = await render(<SafetyTeamList devices={[]} reports={[]} onSelect={jest.fn()} otherTeamsNeedYou />);
    expect(view.queryByText('No alerts')).toBeNull();
    expect(view.getByText('This team is fine')).toBeTruthy();
  });
});

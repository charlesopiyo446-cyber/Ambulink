import React from 'react';
import ReportsHubScreen from '../management/ReportsHubScreen';

// Fleet Reports tab — shared reports console (dispatch, driver performance,
// financial, trip history) with CSV export. Role-scoped inside the hub.
const FleetReportsScreen: React.FC = () => <ReportsHubScreen />;

export default FleetReportsScreen;

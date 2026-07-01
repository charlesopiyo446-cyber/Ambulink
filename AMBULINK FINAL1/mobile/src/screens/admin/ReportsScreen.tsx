import React from 'react';
import ReportsHubScreen from '../management/ReportsHubScreen';

// Admin Reports tab — shared reports console (dispatch, driver performance,
// SLA, financial, trip history) with CSV export. Role-scoped inside the hub.
const ReportsScreen: React.FC = () => <ReportsHubScreen />;

export default ReportsScreen;

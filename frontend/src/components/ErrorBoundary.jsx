import { Component } from 'react';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { Button, EmptyState } from './ui';
import { reportError } from '../utils/reportError';

/** Shows a message in place of a page that broke, and reports the error, instead of leaving the screen empty. */
export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  /** Opening another page (`resetKey` changes) clears the message. */
  componentDidUpdate(prev) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  componentDidCatch(err) {
    reportError(err);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert">
        <EmptyState
          icon={TriangleAlert}
          title="हे पान उघडताना त्रुटी आली"
          description="जतन केलेली माहिती सुरक्षित आहे. पान पुन्हा उघडून पहा. त्रुटी परत आल्यास प्रशासकाला कळवा."
          action={<Button icon={RefreshCw} onClick={() => window.location.reload()}>पुन्हा उघडा</Button>}
        />
      </div>
    );
  }
}

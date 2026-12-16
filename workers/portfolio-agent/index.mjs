import homepage from '../../index.html';
import { createPilot } from './pilot.mjs';

const serve = createPilot(homepage);

export default {
  fetch(request, env, context) {
    context.passThroughOnException();
    return serve(request);
  },
};

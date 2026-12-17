// The default import pulls in all of lodash, not just kebabCase.
import _ from 'lodash';

export const slugify = (text) => _.kebabCase(text);

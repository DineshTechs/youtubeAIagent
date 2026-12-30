import {Router} from 'express'; import {generateDaily,getStatus,activeJobs,latestJob,retryJob,cancelJob} from '../controllers/agentController.js';
const r=Router(); r.post('/generate',generateDaily); r.get('/active',activeJobs); r.get('/latest',latestJob); r.post('/retry/:id',retryJob); r.post('/cancel/:id',cancelJob); r.get('/status/:id',getStatus); export default r;

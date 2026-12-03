// Draft scripts transcribed from the owner's 208-page PDF, pp. 86–88.
// Generation stages recordings for listening. It does not approve publication.
const rows=[
 ['new-year',"Happy New Year! New journeys await with Bazaara.",'Bright'],
 ['valentines',"Happy Valentine's Day. Make every journey special.",'Warm'],
 ['womens-day','Celebrating women and the journeys they lead.','Celebratory'],
 ['mothers-day',"Happy Mother's Day from Bazaara.",'Affectionate'],
 ['april-fools',"No tricks - just journeys. Happy April Fools' Day!",'Playful'],
 ['palm-sunday','Wishing you a peaceful Palm Sunday.','Calm'],
 ['good-friday','Wishing you a peaceful Good Friday.','Dignified'],
 ['easter-sunday','Happy Easter! Wishing you joyful journeys.','Joyful'],
 ['easter-monday','Enjoy your Easter Monday with Bazaara.','Relaxed'],
 ['workers-day','Celebrating the people who keep us moving.','Appreciative'],
 ['africa-day',"Celebrating Africa's people, cultures and journeys.",'Proud'],
 ['childrens-day',"Happy Children's Day! Enjoy the little adventures.",'Cheerful'],
 ['fathers-day',"Happy Father's Day from Bazaara.",'Appreciative'],
 ['democracy-day','Happy Democracy Day, Nigeria.','Respectful'],
 ['friendship-day','Great journeys are better with friends.','Friendly'],
 ['youth-day','Celebrating young people and the journeys ahead.','Upbeat'],
 ['independence-day','Happy Independence Day, Nigeria!','Proud'],
 ['teachers-day','Thank you to the teachers guiding every generation.','Grateful'],
 ['halloween','Happy Halloween... your next journey awaits.','Haunting; optional night greeting'],
 ['christmas-eve',"It's Christmas Eve. Let the celebrations begin.",'Anticipatory'],
 ['christmas-day','Merry Christmas from Bazaara!','Warm'],
 ['boxing-day','Keep the celebrations moving. Happy Boxing Day!','Relaxed'],
 ['new-years-eve',"Here's to the journeys ahead. Happy New Year from Bazaara!",'Excited'],
 ['drivers-day',"Thank you to the drivers behind every journey. Happy Bazaara Drivers' Day!",'Grateful'],
];
export const SEASONAL_LILLY_CATALOG=Object.freeze(Object.fromEntries(rows.map(([event,text,direction])=>['seasonal.'+event,Object.freeze({text,event,direction,sourcePage:rows.findIndex(row=>row[0]===event)<8?86:rows.findIndex(row=>row[0]===event)<16?87:88,draft:true})])));

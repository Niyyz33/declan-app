-- meet-spot map links for the morning confirmation text (city added so the pin lands in the right place)
update partners set meet_map_url = 'https://www.google.com/maps/search/?api=1&query=World+Gym+Stafford+Brisbane+QLD' where name = 'Ethan' and meet_map_url is null;
update partners set meet_map_url = 'https://www.google.com/maps/search/?api=1&query=Cambridge+Park+Townsville+QLD' where name = 'Declan' and meet_map_url is null;
-- Quinn's spot was left over from his Townsville trial; he is Melbourne now
update partners set meet_location = null where name = 'Quinn' and meet_location = 'Outside of Coles North Ward';

const {inventory}=require("./square-products");
exports.handler=async event=>{
 const headers={"Content-Type":"application/json","Cache-Control":"no-store"};
 if(event.httpMethod!=="GET") return {statusCode:405,headers,body:JSON.stringify({error:"GET required"})};
 try {return {statusCode:200,headers,body:JSON.stringify({products:await inventory()})};}
 catch(e){console.error("Inventory failed",e);return {statusCode:503,headers,body:JSON.stringify({error:"Inventory temporarily unavailable"})};}
};
